import {StackActions, useNavigation} from "@react-navigation/native";
import {NavigationBar} from "expo-navigation-bar";
import React, {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {
  AccessibilityActionEvent,
  LayoutChangeEvent,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  View,
  useWindowDimensions,
} from "react-native";
import {Gesture, GestureDetector} from "react-native-gesture-handler";
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import {useSafeAreaInsets} from "react-native-safe-area-context";
import type {OnProgressData, VideoRef} from "react-native-video";

import {PhoneMiniPlayerControls} from "./PhoneMiniPlayerControls";
import PhoneOverlayPlayer, {
  type PhoneOverlayPlayerRef,
} from "./PhoneOverlayPlayer";
import {PhoneVideoSettingsSheet} from "./PhoneVideoSettingsSheet";
import {VideoPlayerPhone} from "./VideoPlayerPhone";
import {
  MINI_PLAYER_PROGRESS_HEIGHT,
  getPlaybackFraction,
  type Size,
} from "./miniPlayerModel";
import {
  isAutoplayEnabled,
  resolveUpNext,
  type UpNextVideo,
} from "./phoneAutoplayModel";
import {FULLSCREEN_FADE_MS, FULLSCREEN_RESIZE_MS} from "./phoneRotationModel";

import VideoPlayerNative from "@/components/video/VideoPlayerNative";
import VideoPlayerVLC from "@/components/video/VideoPlayerVLC";
import {useAppData} from "@/context/AppDataContext";
import {usePlaylistManagerContext} from "@/context/PlaylistManagerContext";
import {useVideoDownloadSheet} from "@/context/VideoDownloadSheetContext";
import type {PhoneVideoTarget} from "@/context/VideoSessionContext";
import type {VideoPresentation} from "@/context/videoSessionModel";
import {
  useAirPlaySession,
  useExternalPlaybackGuard,
} from "@/hooks/airplay/useExternalPlayback";
import {useMirroringHint} from "@/hooks/airplay/useMirroringHint";
import useChannelManager from "@/hooks/channel/useChannelManager";
import useVideoComments from "@/hooks/comments/useVideoComments";
import {useVideoDownloadState} from "@/hooks/downloader/useVideoDownloadState";
import {useSleepTimerFired} from "@/hooks/general/useSleepTimer";
import useLiveChat from "@/hooks/liveChat/useLiveChat";
import useOrientationChange from "@/hooks/ui/useOrientationChange";
import useVideoDetails from "@/hooks/useVideoDetails";
import {useDescriptionLinkPress} from "@/hooks/video/useDescriptionLinkPress";
import usePlayerFullscreen from "@/hooks/video/usePlayerFullscreen";
import {
  registerVideoRemoteCommands,
  resolvePreviousCommand,
  updateForwardVideos,
  updateRecentVideoIds,
  updateVideoHistory,
  type VideoSwap,
} from "@/hooks/video/videoRemoteCommands";
import {isOverlayPlayerEnabled} from "@/hooks/video/videoScreenHeader";
import {useTranslation} from "@/localization";
import {AppIconButton, ErrorState} from "@/ui/components";
import {useAppChrome} from "@/ui/layout";
import {
  ActionBarItem,
  CommentList,
  LiveChatPanel,
  MediaFeed,
  SheetPanel,
  VideoDescriptionPanel,
  VideoDetailHeader,
  VideoDetailSkeleton,
  VideoQueuePanel,
  createVideoDetailViewModel,
  getVideoDetailLayout,
} from "@/ui/patterns";
import {useAppTheme} from "@/ui/theme";
import Logger from "@/utils/Logger";
import {sleepTimer} from "@/utils/SleepTimer";
import {isNetworkError} from "@/utils/network/connectivity";
import {shareVideo} from "@/utils/shareVideo";

const LOGGER = Logger.extend("VIDEO_DETAIL");

type PanelId =
  | "description"
  | "comments"
  | "liveChat"
  | "queue"
  | "playerSettings";

export interface PhoneWatchViewProps {
  target: PhoneVideoTarget;
  presentation: VideoPresentation;
  /** 0 while expanded, 1 as mini player; follows the finger in between. */
  progress: SharedValue<number>;
  /** Whether this player can shrink into the mini player at all. */
  minimizable: boolean;
  onMinimize: () => void;
  onClose: () => void;
  /** Autoplay and the up-next button swap the video in place. */
  onReplace: (target: PhoneVideoTarget) => void;
  onDragDown: (translationY: number) => void;
  onDragDownEnd: (translationY: number, velocityY: number) => void;
  /** Tap and drag of the mini player, composed by the host. */
  miniGesture: ReturnType<typeof Gesture.Exclusive>;
  /** Size of the floating mini player the video shrinks into. */
  miniSize: Size;
  onExpand: () => void;
  /** The app is Android's picture-in-picture window; only the video fits. */
  pictureInPicture: boolean;
}

/**
 * Video detail for phone and tablet, rendered by the persistent watch host.
 * Expanded it is the full video screen; minimized only the video remains,
 * floating in a corner with the mini player's buttons on top of it.
 *
 * Phone and tablet share it: the arrangement is decided by
 * `getVideoDetailLayout` from the layout class and the orientation, not by
 * the device type.
 */
export default function PhoneWatchView({
  target,
  presentation,
  progress,
  minimizable,
  onMinimize,
  onClose,
  onReplace,
  onDragDown,
  onDragDownEnd,
  miniGesture,
  miniSize,
  onExpand,
  pictureInPicture,
}: PhoneWatchViewProps) {
  const {theme, reduceMotion} = useAppTheme();
  const {t} = useTranslation();
  const {layout} = useAppChrome();
  const {width, height} = useWindowDimensions();
  const expanded = presentation === "expanded";
  // Before the source is chosen: an AirPlay session makes the details prefer
  // sources the Apple TV can load itself.
  const airPlaySession = useAirPlaySession();

  const {
    YTVideoInfo,
    videoUrl,
    loading,
    error,
    refresh,
    watchNextFeed,
    fetchNextVideoContinue,
    actionData,
    like,
    dislike,
    removeRating,
    playbackSource,
    startTime,
    reportPlaybackFailure,
    onPlaybackActive,
    onPlaybackAdvanced,
    playbackAttemptKey,
    playbackFailureKey,
    reportProgress,
    trackWatchProgress,
    trackWatchEnded,
  } = useVideoDetails(
    target.navEndpoint ?? target.videoId,
    undefined,
    target.startSeconds,
    {preferAirPlaySources: airPlaySession.requested},
  );

  const {appSettings, updateSettings} = useAppData();
  const autoplay = isAutoplayEnabled(appSettings);
  // Videos played in this session, so next and autoplay move on instead of
  // returning to one of them.
  const recentVideoIds = useRef<string[]>([]);
  // The videos the remote "previous" command came back from.
  const forwardVideos = useRef<UpNextVideo[]>([]);
  // Both lists are read when a video has loaded, not on the swap itself: until
  // then the player still shows the ended video, and a new up next would make
  // autoplay skip the one that is loading.
  const upNext = useMemo(
    () =>
      YTVideoInfo
        ? (forwardVideos.current.at(-1) ??
          resolveUpNext(
            YTVideoInfo,
            watchNextFeed,
            new Set([...recentVideoIds.current, YTVideoInfo.id]),
          ))
        : undefined,
    [YTVideoInfo, watchNextFeed],
  );
  // The same player setting as on TV: the own overlay draws YouTube's
  // controls above the native player, and VLC always runs behind it.
  const overlayEnabled = isOverlayPlayerEnabled(appSettings);
  const {
    fullscreen: fullscreenState,
    requestedFullscreen,
    toggleFullscreen,
  } = usePlayerFullscreen({
    // Turning the phone means nothing to the small window.
    followRotation: overlayEnabled && !pictureInPicture,
    active: expanded,
  });
  const insets = useSafeAreaInsets();
  // The native controls bring their own full screen.
  const fullscreen = overlayEnabled && fullscreenState;
  // Only the player is on screen, without the details around it.
  const playerOnly = fullscreen || pictureInPicture;

  // Entering full screen fades the details around the player out before the
  // phone turns, and they come back only once it has turned back; in between
  // the player is alone on black. See `FULLSCREEN_FADE_MS`.
  const hideDetails = overlayEnabled && (requestedFullscreen || fullscreen);
  const detailsHidden = useSharedValue(0);
  useEffect(() => {
    detailsHidden.value = withTiming(hideDetails ? 1 : 0, {
      duration: reduceMotion ? 0 : FULLSCREEN_FADE_MS,
    });
  }, [detailsHidden, hideDetails, reduceMotion]);

  // The player grows into full screen and shrinks back instead of jumping.
  // Its size is taken over by `resizeWidth`/`resizeHeight` from the moment
  // full screen is asked for until shortly after it has been left; outside
  // of that the regular layout (and the mini player drag) sizes it directly.
  // It stays in charge a little longer than the details are hidden, so the
  // shrink after leaving can finish.
  const [resizeActive, setResizeActive] = useState(false);
  if (hideDetails && !resizeActive) {
    setResizeActive(true);
  }
  useEffect(() => {
    if (hideDetails) {
      return;
    }
    const timer = setTimeout(
      () => setResizeActive(false),
      FULLSCREEN_RESIZE_MS,
    );
    return () => clearTimeout(timer);
  }, [hideDetails]);
  const resizeActiveRef = useRef(resizeActive);
  resizeActiveRef.current = resizeActive;
  // Follow the laid out size while the regular layout is in charge, so a
  // resize starts exactly where the player was.
  const resizeWidth = useSharedValue(0);
  const resizeHeight = useSharedValue(0);
  // Where the player ends, measured from the top of the watch view. The
  // conversation sheets open below it, so the video keeps playing in view.
  const [bodyTop, setBodyTop] = useState(0);
  const [playerBottom, setPlayerBottom] = useState(0);
  const onPlayerLayout = useCallback(
    (event: LayoutChangeEvent) => {
      if (resizeActiveRef.current || pictureInPicture) {
        return;
      }
      const frame = event.nativeEvent.layout;
      resizeWidth.value = frame.width;
      resizeHeight.value = frame.height;
      setPlayerBottom(frame.y + frame.height);
    },
    [pictureInPicture, resizeHeight, resizeWidth],
  );

  const [landscape, setLandscape] = useState(false);
  useOrientationChange(orientation => {
    setLandscape(orientation === "LANDSCAPE");
  });

  const detailLayout = useMemo(
    () => getVideoDetailLayout({layout, landscape}),
    [landscape, layout],
  );

  const [panel, setPanel] = useState<PanelId>();
  const [subscribed, setSubscribed] = useState(false);
  const [paused, setPaused] = useState(false);
  const playerRef = useRef<PhoneOverlayPlayerRef>(null);

  // VLC cannot open the offline manifest (a `data:` master or loopback
  // playlists), so a download always plays in the native player.
  const vlcPlayer =
    !!appSettings.vlcEnabled && playbackSource?.kind !== "offline";
  // VLC renders itself and cannot hand off; only the native player does
  // AirPlay video. Its audio still follows the system route.
  const airPlayVideo = airPlaySession.route.supported && !vlcPlayer;
  const airPlay = useExternalPlaybackGuard(airPlaySession, {
    videoId: YTVideoInfo?.id,
    source: playbackSource,
    paused,
  });
  const {reportError: reportAirPlayError} = airPlay;
  useMirroringHint(
    airPlayVideo && airPlay.showMirroringHint,
    expanded,
    airPlay.dismissMirroringHint,
  );
  const onPlaybackFailure = useCallback(
    (reason: string) => {
      reportAirPlayError();
      reportPlaybackFailure(reason);
    },
    [reportAirPlayError, reportPlaybackFailure],
  );
  const externalPlaybackProps = airPlayVideo
    ? {
        allowsExternalPlayback: airPlay.allowsExternalPlayback,
        onExternalPlaybackChange: airPlaySession.onExternalPlaybackChange,
      }
    : undefined;
  // Once the user followed the hint and mirrors the screen, the TV shows the
  // whole phone screen; full screen leaves only the video on it. Done once
  // per mirroring session, so leaving full screen again is respected.
  const mirroring = airPlaySession.route.mirroring;
  const enterFullscreenForMirroring =
    airPlayVideo &&
    airPlay.mirroringFallback &&
    mirroring &&
    overlayEnabled &&
    expanded;
  const mirroredFullscreenDone = useRef(false);
  useEffect(() => {
    if (!mirroring) {
      mirroredFullscreenDone.current = false;
      return;
    }
    if (!enterFullscreenForMirroring || mirroredFullscreenDone.current) {
      return;
    }
    mirroredFullscreenDone.current = true;
    if (!fullscreen) toggleFullscreen();
  }, [enterFullscreenForMirroring, fullscreen, mirroring, toggleFullscreen]);
  // The fallback player with native controls, used when the overlay is off.
  const nativePlayerRef = useRef<VideoRef>(null);
  // Jumping to a point in the video plays it from there, as on YouTube.
  const seekTo = useCallback((seconds: number) => {
    if (playerRef.current) {
      playerRef.current.seek(seconds);
      playerRef.current.play();
    } else {
      nativePlayerRef.current?.seek(seconds);
      nativePlayerRef.current?.resume();
    }
  }, []);
  const descriptionLinks = useDescriptionLinkPress({
    currentVideoId: YTVideoInfo?.id,
    onSeek: seekTo,
  });
  const playFraction = useSharedValue(0);

  // The sheets belong to the expanded screen; the mini player and picture in
  // picture have no room.
  useEffect(() => {
    if (!expanded || pictureInPicture) {
      setPanel(undefined);
    }
  }, [expanded, pictureInPicture]);

  const commentVideoId = YTVideoInfo?.id ?? target.videoId;
  const comments = useVideoComments(commentVideoId, panel === "comments");
  const liveChat = useLiveChat(
    commentVideoId,
    YTVideoInfo?.channel_id,
    panel === "liveChat" && Boolean(YTVideoInfo?.livestream),
  );
  const navigation = useNavigation();
  // Pushed, because the channel may be the screen under the player already.
  const openChannel = useCallback(
    (channelId: string) => {
      setPanel(undefined);
      navigation.dispatch(StackActions.push("ChannelScreen", {channelId}));
    },
    [navigation],
  );
  const commentLinks = useMemo(
    () => ({
      durationSeconds: YTVideoInfo?.durationSeconds,
      onLinkPress: (url: string) => {
        setPanel(undefined);
        descriptionLinks.openLink(url);
      },
      onHashtagPress: (tag: string) => {
        setPanel(undefined);
        descriptionLinks.openHashtag(tag);
      },
      onTimestampPress: (seconds: number) => {
        setPanel(undefined);
        seekTo(seconds);
      },
    }),
    [YTVideoInfo?.durationSeconds, descriptionLinks, seekTo],
  );

  const {save} = usePlaylistManagerContext();
  const {open: openDownload} = useVideoDownloadSheet();
  const videoDownload = useVideoDownloadState(YTVideoInfo?.id);
  const {subscribe, unsubscribe} = useChannelManager();

  useEffect(() => {
    setSubscribed(YTVideoInfo?.subscribed ?? false);
  }, [YTVideoInfo?.subscribed]);

  const model = useMemo(
    () =>
      YTVideoInfo
        ? createVideoDetailViewModel(YTVideoInfo, {
            translate: t,
            liked: actionData?.liked,
            disliked: actionData?.disliked,
            canDownload: Boolean(openDownload),
            download: {
              status: videoDownload.status,
              progress: videoDownload.progress,
            },
            canShare: true,
            canOpenComments: true,
            canOpenLiveChat: true,
          })
        : undefined,
    [
      YTVideoInfo,
      actionData?.disliked,
      actionData?.liked,
      openDownload,
      videoDownload.status,
      videoDownload.progress,
      t,
    ],
  );

  const onSubscribe = useCallback(
    (next: boolean) => {
      const channelId = YTVideoInfo?.channel_id;

      if (!channelId) {
        LOGGER.warn("Video has no channel id, cannot change subscription");
        return;
      }

      // Optimistic: the button is the only feedback the request has.
      setSubscribed(next);
      (next ? subscribe(channelId) : unsubscribe(channelId))?.catch(reason => {
        LOGGER.warn("Subscription change failed: ", reason);
        setSubscribed(!next);
      });
    },
    [YTVideoInfo?.channel_id, subscribe, unsubscribe],
  );

  // For the remote "previous" command, which restarts a video once it has
  // played a few seconds, and for the start time of a shared link.
  const lastPositionSeconds = useRef(0);

  // Asked at the moment of the command: progress events can lag behind,
  // e.g. with the screen locked.
  const getPositionSeconds = useCallback(async () => {
    try {
      if (playerRef.current) {
        return await playerRef.current.getCurrentPositionSeconds();
      }
      if (nativePlayerRef.current) {
        return await nativePlayerRef.current.getCurrentPosition();
      }
    } catch (positionError) {
      LOGGER.debug("Could not read the playback position: ", positionError);
    }
    return lastPositionSeconds.current;
  }, []);

  const actions = useMemo<ActionBarItem[]>(() => {
    if (!model || !YTVideoInfo) {
      return [];
    }

    const handlers: Record<string, () => void> = {
      like: () =>
        (actionData?.liked ? removeRating() : like()).catch(LOGGER.warn),
      dislike: () =>
        (actionData?.disliked ? removeRating() : dislike()).catch(LOGGER.warn),
      save: () => save([YTVideoInfo.id]),
      download: () =>
        openDownload?.({
          videoId: YTVideoInfo.id,
          title: YTVideoInfo.title,
          thumbnailUrl: YTVideoInfo.thumbnailImage?.url,
        }),
      share: () => {
        getPositionSeconds().then(position =>
          shareVideo(YTVideoInfo, position, t),
        );
      },
      description: () => setPanel("description"),
      comments: () => setPanel("comments"),
      liveChat: () => setPanel("liveChat"),
      queue: () => setPanel("queue"),
    };

    return model.actions.map(action => ({
      ...action,
      onPress: handlers[action.id],
    }));
  }, [
    YTVideoInfo,
    actionData?.disliked,
    actionData?.liked,
    dislike,
    getPositionSeconds,
    openDownload,
    like,
    model,
    removeRating,
    save,
    t,
  ]);

  const durationSeconds = YTVideoInfo?.durationSeconds;
  const {reportProgress: reportAirPlayProgress} = airPlay;
  const onPlayerProgress = useCallback(
    (data: OnProgressData) => {
      lastPositionSeconds.current = data.currentTime;
      reportProgress(data.currentTime);
      reportAirPlayProgress(data.currentTime);
      trackWatchProgress(data.currentTime);
      sleepTimer.check();
      playFraction.value = getPlaybackFraction(
        data.currentTime,
        data.seekableDuration > 0
          ? data.seekableDuration
          : (durationSeconds ?? 0),
      );
    },
    [
      durationSeconds,
      playFraction,
      reportAirPlayProgress,
      reportProgress,
      trackWatchProgress,
    ],
  );

  // How the next swap of the shown video happens; anything not marked is a
  // video the user opened.
  const pendingSwap = useRef<VideoSwap>("open");
  const onPlayNext = useCallback(
    (next: UpNextVideo) => {
      pendingSwap.current = "advance";
      // The same view instead of a new one, so full screen and its
      // orientation survive the switch, as in the YouTube app.
      onReplace({
        videoId: next.videoId,
        navEndpoint: next.navEndpoint,
        startSeconds: undefined,
      });
    },
    [onReplace],
  );

  // The next/autoplay chain the remote "previous" command can walk back.
  const videoHistory = useRef<PhoneVideoTarget[]>([]);
  const shownTarget = useRef(target);
  const loadedInfo = useRef(YTVideoInfo);
  useEffect(() => {
    const left = shownTarget.current;
    shownTarget.current = target;
    if (left.videoId === target.videoId) {
      return;
    }
    lastPositionSeconds.current = 0;
    recentVideoIds.current = updateRecentVideoIds(
      recentVideoIds.current,
      left.videoId,
      target.videoId,
      pendingSwap.current,
    );
    const leftInfo =
      loadedInfo.current?.id === left.videoId ? loadedInfo.current : undefined;
    forwardVideos.current = updateForwardVideos(
      forwardVideos.current,
      {
        videoId: left.videoId,
        navEndpoint: left.navEndpoint,
        title: leftInfo?.title,
        author: leftInfo?.author?.name,
        thumbnailUrl: leftInfo?.thumbnailImage?.url,
      },
      target.videoId,
      pendingSwap.current,
    );
    videoHistory.current = updateVideoHistory(
      videoHistory.current,
      {...left, startSeconds: undefined},
      pendingSwap.current,
    );
    pendingSwap.current = "open";
  }, [target]);
  // After the swap effect, which still needs the info of the video it left.
  useEffect(() => {
    if (YTVideoInfo) {
      loadedInfo.current = YTVideoInfo;
    }
  }, [YTVideoInfo]);

  // The native controls have no countdown screen, so autoplay moves straight
  // on, as the mini player does. It also keeps playback going with the screen
  // locked, where a countdown could outlast the app's background time.
  const onNativePlayerEnd = useCallback(() => {
    trackWatchEnded();
    if (!sleepTimer.consumeEnd() && autoplay && upNext) {
      onPlayNext(upNext);
    }
  }, [autoplay, onPlayNext, trackWatchEnded, upNext]);

  useSleepTimerFired(() => {
    playerRef.current?.pause();
    nativePlayerRef.current?.pause();
  });

  // Back to the start without changing play/pause: a paused video stays
  // paused, as in music players.
  const restart = useCallback(() => {
    if (playerRef.current) {
      playerRef.current.seek(0);
    } else {
      nativePlayerRef.current?.seek(0);
    }
  }, []);

  // Lock screen, Control Center and headphone next/previous; the music
  // player routes them here while this video is the active media.
  useEffect(
    () =>
      registerVideoRemoteCommands({
        next: () => {
          // Right after "previous" the up next is still that of the video left.
          const next = forwardVideos.current.at(-1) ?? upNext;
          if (next) {
            onPlayNext(next);
          }
        },
        previous: () => {
          getPositionSeconds()
            .then(position => {
              const action = resolvePreviousCommand(
                position,
                videoHistory.current.length > 0,
              );
              const previousVideo =
                action === "previous" ? videoHistory.current.pop() : undefined;
              if (previousVideo) {
                pendingSwap.current = "back";
                onReplace(previousVideo);
              } else {
                restart();
              }
            })
            .catch(LOGGER.warn);
        },
      }),
    [getPositionSeconds, onPlayNext, onReplace, restart, upNext],
  );

  const playerAspectRatio = detailLayout.playerAspectRatio;
  const split = detailLayout.mode === "split" && !playerOnly;
  const expandedPlayerWidth = split
    ? width * detailLayout.playerColumnRatio
    : width;

  // The target of a full screen resize, in layout like the mini player
  // transition below for the same reason. On a phone the turn has finished by
  // the time `fullscreen` changes (see `usePlayerFullscreen`), so the window
  // size is already the one to grow into or shrink back within.
  const resizeTargetWidth = fullscreen ? width : expandedPlayerWidth;
  const resizeTargetHeight = fullscreen
    ? height
    : expandedPlayerWidth / playerAspectRatio;
  useEffect(() => {
    if (!resizeActive) {
      return;
    }
    const config = {duration: reduceMotion ? 0 : FULLSCREEN_RESIZE_MS};
    resizeWidth.value = withTiming(resizeTargetWidth, config);
    resizeHeight.value = withTiming(resizeTargetHeight, config);
  }, [
    reduceMotion,
    resizeActive,
    resizeHeight,
    resizeTargetHeight,
    resizeTargetWidth,
    resizeWidth,
  ]);
  // Layout, not a scale transform: Android's video surface does not follow
  // transforms reliably, and the player keeps its node either way.
  // One style sets both sizes in every state. Reanimated keeps a prop an
  // animated style stops returning, so a separate resize style that went
  // back to `{}` left the player at its last animated size — after leaving
  // full screen on a tablet it reached into the column beside it.
  const playerFrameStyle = useAnimatedStyle(() => {
    if (pictureInPicture) {
      return {width: "100%", height: "100%"};
    }
    if (resizeActive) {
      return {width: resizeWidth.value, height: resizeHeight.value};
    }
    const frameWidth = interpolate(
      progress.value,
      [0, 1],
      [expandedPlayerWidth, miniSize.width],
      Extrapolation.CLAMP,
    );
    return {width: frameWidth, height: frameWidth / playerAspectRatio};
  });
  // The top inset gives way to the player in full screen at the pace of the
  // resize; switching it with the layout made the player jump up first.
  const fullscreenProgress = useSharedValue(fullscreen ? 1 : 0);
  useEffect(() => {
    fullscreenProgress.value = withTiming(fullscreen ? 1 : 0, {
      duration: reduceMotion ? 0 : FULLSCREEN_RESIZE_MS,
    });
  }, [fullscreen, fullscreenProgress, reduceMotion]);
  const containerStyle = useAnimatedStyle(() => ({
    paddingTop: pictureInPicture
      ? 0
      : interpolate(
          progress.value,
          [0, 1],
          [insets.top * (1 - fullscreenProgress.value), 0],
          Extrapolation.CLAMP,
        ),
  }));
  const detailFadeStyle = useAnimatedStyle(() => ({
    opacity: pictureInPicture
      ? 0
      : interpolate(progress.value, [0, 0.5], [1, 0], Extrapolation.CLAMP) *
        (1 - detailsHidden.value),
  }));
  const miniLayerStyle = useAnimatedStyle(() => ({
    opacity: pictureInPicture
      ? 0
      : interpolate(progress.value, [0.6, 1], [0, 1], Extrapolation.CLAMP),
  }));
  const progressFillStyle = useAnimatedStyle(() => ({
    width: `${playFraction.value * 100}%`,
  }));

  // The detail content stays mounted under the mini player; neither touch nor
  // a screen reader may reach it there.
  const hiddenWhileMini = {
    pointerEvents: expanded ? ("auto" as const) : ("none" as const),
    accessibilityElementsHidden: !expanded,
    importantForAccessibility: expanded
      ? ("auto" as const)
      : ("no-hide-descendants" as const),
  };

  const leave = minimizable ? onMinimize : onClose;
  const miniTitle = YTVideoInfo?.title ?? t("common.loading");

  const onMiniAccessibilityAction = (event: AccessibilityActionEvent) => {
    switch (event.nativeEvent.actionName) {
      case "activate":
      case "expand":
        onExpand();
        break;
      case "close":
        onClose();
        break;
    }
  };

  const miniLayer = minimizable ? (
    <Animated.View
      accessibilityElementsHidden={expanded}
      importantForAccessibility={expanded ? "no-hide-descendants" : "auto"}
      pointerEvents={expanded ? "none" : "box-none"}
      style={[styles.miniLayer, miniSize, miniLayerStyle]}>
      <GestureDetector gesture={miniGesture}>
        <View
          accessible
          accessibilityActions={[
            {name: "activate"},
            {name: "expand", label: t("video.miniPlayer.expand")},
            {name: "close", label: t("video.miniPlayer.close")},
          ]}
          accessibilityHint={t("video.miniPlayer.expand")}
          accessibilityLabel={t("video.miniPlayer.label", {title: miniTitle})}
          accessibilityRole={"button"}
          onAccessibilityAction={onMiniAccessibilityAction}
          style={StyleSheet.absoluteFill}
          testID={"video-mini-player"}
        />
      </GestureDetector>
      <PhoneMiniPlayerControls
        closeLabel={t("video.miniPlayer.close")}
        loading={!videoUrl}
        onClose={onClose}
        onTogglePlay={() => playerRef.current?.togglePlay()}
        pauseLabel={t("video.player.pause")}
        paused={paused}
        playLabel={t("video.player.play")}
      />
      <View
        pointerEvents={"none"}
        style={[styles.miniProgress, {backgroundColor: theme.colors.divider}]}>
        <Animated.View
          style={[
            styles.miniProgressFill,
            {backgroundColor: theme.colors.brand},
            progressFillStyle,
          ]}
        />
      </View>
    </Animated.View>
  ) : null;

  // Loading and error states have no player and so no chevron; they get a
  // back button of their own where the chevron will be.
  const stateView = (content: React.ReactNode) => (
    <Animated.View
      style={[
        styles.container,
        {backgroundColor: theme.colors.background},
        containerStyle,
      ]}>
      <Animated.View
        {...hiddenWhileMini}
        style={[styles.container, detailFadeStyle]}>
        {content}
        <View style={[styles.stateBack, {top: 0, left: theme.spacing.sm}]}>
          <AppIconButton
            accessibilityLabel={
              minimizable ? t("video.miniPlayer.minimize") : t("common.close")
            }
            icon={minimizable ? "keyboard-arrow-down" : "close"}
            onPress={leave}
          />
        </View>
      </Animated.View>
      {miniLayer}
    </Animated.View>
  );

  if (!YTVideoInfo) {
    if (error) {
      return stateView(
        <ErrorState
          error={error}
          message={
            isNetworkError(error)
              ? undefined
              : t(playbackFailureKey ?? "video.unavailable.message")
          }
          onRetry={() => refresh()}
          title={
            isNetworkError(error) ? undefined : t("video.unavailable.title")
          }
        />,
      );
    }

    return stateView(<VideoDetailSkeleton />);
  }

  if (!videoUrl && !loading) {
    return stateView(
      <ErrorState
        message={
          playbackFailureKey
            ? t(playbackFailureKey)
            : (YTVideoInfo.originalData.playability_status?.reason ??
              t("video.unavailable.message"))
        }
        onRetry={() => refresh()}
        title={t("video.unavailable.title")}
      />,
    );
  }

  const header =
    model !== undefined ? (
      <VideoDetailHeader
        actions={actions}
        compact={detailLayout.reducedChrome}
        model={model}
        onOpenDescription={() => setPanel("description")}
        onSubscribe={onSubscribe}
        subscribed={subscribed}
      />
    ) : null;

  const player = (
    <Animated.View
      onLayout={onPlayerLayout}
      style={[
        styles.playerFrame,
        resizeActive
          ? undefined
          : playerOnly
            ? styles.playerFullscreen
            : {aspectRatio: playerAspectRatio},
        pictureInPicture && styles.pictureInPicture,
        playerFrameStyle,
      ]}>
      {videoUrl && overlayEnabled ? (
        <PhoneOverlayPlayer
          // Autoplay swaps the video in this view; a fresh player per video
          // starts without the ended state of the previous one.
          key={YTVideoInfo.id}
          ref={playerRef}
          VideoComponent={vlcPlayer ? VideoPlayerVLC : VideoPlayerNative}
          VideoComponentProps={{
            url: videoUrl,
            audioUrl: playbackSource?.audioUri,
            startPosition: startTime ? startTime * 1000 : undefined,
            videoInfo: YTVideoInfo.originalData,
            onPlaybackFailure,
            onPlaybackActive,
            onPlaybackAdvanced,
            playbackAttemptKey,
            // Kept from the native-controls player: playback goes on in the
            // background and in picture in picture. While the picture is on
            // the TV, picture in picture would only show an empty window.
            // On iOS react-native-video keeps the picture attached while
            // picture in picture is active and otherwise detaches it so the
            // audio continues, e.g. with the screen locked.
            playInBackground: true,
            // Lock screen and Control Center controls for background playback.
            showNotificationControls: Platform.OS === "ios",
            // Android opens the window on every leave while this is set, so
            // it follows playback there; iOS checks that itself.
            enterPictureInPictureOnLeave:
              Platform.OS === "ios" ? !airPlaySession.externalActive : !paused,
            ignoreSilentSwitch: "ignore",
            ...externalPlaybackProps,
          }}
          videoID={YTVideoInfo.id}
          title={YTVideoInfo.title}
          subtitles={YTVideoInfo.subtitles}
          qualityTiers={YTVideoInfo.quality_tiers}
          chapters={YTVideoInfo.chapters}
          storyboard={YTVideoInfo.storyboard}
          endscreen={YTVideoInfo.endscreen}
          fullscreen={fullscreen}
          onToggleFullscreen={toggleFullscreen}
          onOpenSettings={() => setPanel("playerSettings")}
          onMinimize={minimizable ? onMinimize : undefined}
          onProgress={onPlayerProgress}
          onEnd={trackWatchEnded}
          upNext={upNext}
          autoplay={autoplay}
          onToggleAutoplay={() => updateSettings({autoplayEnabled: !autoplay})}
          onPlayNext={onPlayNext}
          // Like the mini player: no controls, and autoplay moves straight on.
          minimized={!expanded || pictureInPicture}
          onPausedChange={setPaused}
          onDragDown={minimizable ? onDragDown : undefined}
          onDragDownEnd={minimizable ? onDragDownEnd : undefined}
          airPlay={
            airPlaySession.route.supported
              ? {
                  buttonVisible: airPlayVideo,
                  externalActive: airPlaySession.externalActive,
                  routeName: airPlaySession.route.routeName,
                }
              : undefined
          }
        />
      ) : videoUrl ? (
        <VideoPlayerPhone
          ref={nativePlayerRef}
          sourceURL={videoUrl}
          startPositionSeconds={startTime}
          onPlaybackFailure={onPlaybackFailure}
          onPlaybackActive={onPlaybackActive}
          onPlaybackAdvanced={onPlaybackAdvanced}
          playbackAttemptKey={playbackAttemptKey}
          onProgress={onPlayerProgress}
          onEnd={onNativePlayerEnd}
          pictureInPicture={pictureInPicture}
          metadata={{
            title: YTVideoInfo.title,
            artist: YTVideoInfo.author?.name,
            imageUri: YTVideoInfo.thumbnailImage?.url,
          }}
          {...externalPlaybackProps}
          style={styles.player}
        />
      ) : (
        <VideoDetailSkeleton metadataOnly />
      )}
    </Animated.View>
  );

  const feed = (
    <MediaFeed
      ListHeaderComponent={detailLayout.metadataBesidePlayer ? null : header}
      items={watchNextFeed ?? []}
      loading={loading}
      onEndReached={fetchNextVideoContinue}
      testID={"watch-next-feed"}
    />
  );

  const sidePanels = split && detailLayout.panelPresentation === "side";
  const sheetPlacement = {
    containerStyle: sidePanels
      ? {left: `${detailLayout.playerColumnRatio * 100}%` as const}
      : undefined,
    fullHeight: sidePanels,
  };
  // Comments and live chat end in a text field and, for the chat, in the
  // newest message. A sheet resting at its lower snap point keeps the bottom
  // of its content off screen, so in the stacked layout these two fill the
  // space below the player instead, as YouTube's app does.
  const belowPlayer = !split && !fullscreen && playerBottom > 0;
  const conversationPlacement = belowPlayer
    ? {containerStyle: {top: bodyTop + playerBottom}, fullHeight: true}
    : sheetPlacement;

  return (
    <Animated.View
      style={[
        styles.container,
        {backgroundColor: playerOnly ? "black" : theme.colors.background},
        containerStyle,
      ]}>
      <StatusBar hidden={fullscreen} animated />
      {/* Android only; the bar comes back with a swipe from the edge. */}
      <NavigationBar hidden={fullscreen} />
      {/* The native controls bring no way back of their own. */}
      {!minimizable && !playerOnly ? (
        <View style={[styles.nativeBar, {paddingStart: theme.spacing.sm}]}>
          <AppIconButton
            accessibilityLabel={t("common.close")}
            icon={"close"}
            onPress={onClose}
          />
        </View>
      ) : null}
      {/*
        Stacked, split, and mini share one tree. The player has to keep its
        exact place in it: rendering it from two different branches makes
        React unmount and remount the native video on every rotation or
        minimize, and playback starts over from the beginning. Only styles
        change between the arrangements.
      */}
      <View
        onLayout={event => setBodyTop(event.nativeEvent.layout.y)}
        style={[styles.body, split && styles.bodySplit]}>
        <View
          style={[
            styles.playerColumn,
            split && styles.playerColumnSplit,
            split && {width: `${detailLayout.playerColumnRatio * 100}%`},
            playerOnly && styles.playerColumnFullscreen,
            pictureInPicture && styles.pictureInPicture,
          ]}>
          {player}
          {split ? (
            <Animated.View
              {...hiddenWhileMini}
              style={[styles.metadataColumn, detailFadeStyle]}>
              <ScrollView>{header}</ScrollView>
            </Animated.View>
          ) : null}
        </View>
        {/* Hidden instead of unmounted: the feed keeps its scroll position. */}
        <Animated.View
          {...hiddenWhileMini}
          style={[
            styles.feedColumn,
            detailFadeStyle,
            playerOnly && styles.hidden,
          ]}>
          {feed}
        </Animated.View>
      </View>
      <SheetPanel
        {...sheetPlacement}
        onClose={() => setPanel(undefined)}
        open={panel === "description"}
        subtitle={model?.metadataLine}
        title={t("video.description.title")}>
        <VideoDescriptionPanel
          description={model?.description}
          inSheet
          durationSeconds={YTVideoInfo?.durationSeconds}
          onLinkPress={url => {
            setPanel(undefined);
            descriptionLinks.openLink(url);
          }}
          onHashtagPress={tag => {
            setPanel(undefined);
            descriptionLinks.openHashtag(tag);
          }}
          onTimestampPress={seconds => {
            setPanel(undefined);
            seekTo(seconds);
          }}
        />
      </SheetPanel>
      <SheetPanel
        {...conversationPlacement}
        onClose={() => setPanel(undefined)}
        open={panel === "comments"}
        subtitle={
          comments.count
            ? t("video.comments.count", {count: comments.count})
            : undefined
        }
        title={t("video.comments.title")}>
        <CommentList
          comments={comments}
          inSheet
          links={commentLinks}
          onOpenChannel={openChannel}
        />
      </SheetPanel>
      {model?.livestream ? (
        <SheetPanel
          {...conversationPlacement}
          onClose={() => setPanel(undefined)}
          open={panel === "liveChat"}
          title={t("video.liveChat.title")}>
          <LiveChatPanel chat={liveChat} inSheet />
        </SheetPanel>
      ) : null}
      {overlayEnabled ? (
        <PhoneVideoSettingsSheet
          {...sheetPlacement}
          onClose={() => setPanel(undefined)}
          open={panel === "playerSettings"}
        />
      ) : null}
      {model?.queue ? (
        <SheetPanel
          {...sheetPlacement}
          onClose={() => setPanel(undefined)}
          open={panel === "queue"}
          subtitle={model.queue.positionLabel}
          title={model.queue.title}>
          <VideoQueuePanel
            entries={YTVideoInfo.playlist?.content ?? []}
            inSheet
            queue={model.queue}
          />
        </SheetPanel>
      ) : null}
      {miniLayer}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  stateBack: {
    position: "absolute",
  },
  nativeBar: {
    flexDirection: "row",
    alignItems: "center",
  },
  // The zIndex keeps the body from being flattened into the container. Without
  // it the player column's zIndex competes with the sheets and the player and
  // the metadata beside it draw over an open sheet.
  body: {
    flex: 1,
    zIndex: 0,
  },
  bodySplit: {
    flexDirection: "row",
  },
  // The player and its column sit above their siblings: the seek bar thumb
  // reaches past the player's bottom edge, over the content below.
  playerColumn: {
    width: "100%",
    zIndex: 1,
  },
  playerFrame: {
    zIndex: 1,
  },
  playerColumnSplit: {
    height: "100%",
  },
  metadataColumn: {
    flex: 1,
  },
  feedColumn: {
    flex: 1,
  },
  player: {
    width: "100%",
    height: "100%",
  },
  playerColumnFullscreen: {
    flex: 1,
  },
  playerFullscreen: {
    flex: 1,
  },
  // Absolute: with flex the column kept its height from before the window
  // shrank, and the video was cut off.
  pictureInPicture: {
    ...StyleSheet.absoluteFill,
  },
  hidden: {
    display: "none",
  },
  miniLayer: {
    position: "absolute",
    top: 0,
    left: 0,
  },
  miniProgress: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: MINI_PLAYER_PROGRESS_HEIGHT,
  },
  miniProgressFill: {
    height: "100%",
  },
});
