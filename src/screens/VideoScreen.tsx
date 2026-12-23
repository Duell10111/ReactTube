import {useFocusEffect} from "@react-navigation/native";
import {NativeStackScreenProps} from "@react-navigation/native-stack";
import React, {useEffect, useMemo, useRef, useState} from "react";
import {StyleSheet, View, TVEventControl} from "react-native";

import VideoComponent from "../components/VideoComponent";
import EndCard from "../components/video/EndCard";
import VideoEndCard from "../components/video/VideoEndCard";
import VideoPlayerNative from "../components/video/VideoPlayerNative";
import VideoPlayerVLC from "../components/video/VideoPlayerVLC";
import VideoPlayer, {
  VideoPlayerRefs,
} from "../components/video/videoPlayer/VideoPlayer";
import useVideoDetails from "../hooks/useVideoDetails";
import LOGGER from "../utils/Logger";

import {BottomMetadata} from "@/components/video/tv/BottomMetadata";
import {useAppData} from "@/context/AppDataContext";
import {useVideoSidePanel} from "@/context/VideoSidePanelContext";
import useChannelDetails from "@/hooks/useChannelDetails";
import {useNativeTextTrackSelection} from "@/hooks/video/useNativeTextTrackSelection";
import {useTranslation} from "@/localization";
import {RootStackParamList} from "@/navigation/RootStackNavigator";
import {ErrorState} from "@/ui/components";
import {VideoDetailSkeleton, createVideoDetailViewModel} from "@/ui/patterns";
import {useTVRemoteEvent} from "@/ui/tv";
import {formatResolutionLabel} from "@/utils/PlaybackSize";
import {isNetworkError} from "@/utils/network/connectivity";

type Props = NativeStackScreenProps<RootStackParamList, "VideoScreen">;

interface PlaybackInformation {
  resolution: string;
}

// TODO: Fix if freeze if video does only provide audio!!
// TODO: Add TV remote input for suggestions https://github.com/react-native-tvos/react-native-tvos/blob/tvos-v0.64.2/README.md

// TODO: Add a button to video player to jump to beginning

export default function VideoScreen({route, navigation}: Props) {
  const {videoId, navEndpoint} = route.params;
  const {
    YTVideoInfo,
    videoUrl,
    loading,
    error,
    playbackSource,
    playbackLadderStep,
    playbackLadderSize,
    reportPlaybackFailure,
    onPlaybackActive,
    onPlaybackAdvanced,
    playbackAttemptKey,
    playbackFailureKey,
    reportProgress,
    startTime,
    watchNextFeed,
    fetchNextVideoContinue,
    like,
    dislike,
    removeRating,
    trackWatchProgress,
    trackWatchEnded,
    refresh,
    actionData,
  } = useVideoDetails(navEndpoint ?? videoId, "TV", route.params.startSeconds);
  const {parsedChannel} = useChannelDetails(YTVideoInfo?.channel_id ?? "");
  const nativeTextTrack = useNativeTextTrackSelection(
    YTVideoInfo?.subtitles,
    playbackSource?.kind,
  );
  const [playbackInfos, setPlaybackInfos] = useState<PlaybackInformation>();
  const [showEndCard, setShowEndCard] = useState(false);
  // TODO: Workaround maybe replace with two components
  const [ended, setEnded] = useState(false);

  const {appSettings} = useAppData();
  const {prepare: prepareSidePanel} = useVideoSidePanel();
  const {t} = useTranslation();
  const detailModel = useMemo(
    () =>
      YTVideoInfo
        ? createVideoDetailViewModel(YTVideoInfo, {
            translate: t,
            canOpenComments: true,
          })
        : undefined,
    [YTVideoInfo, t],
  );
  const videoPlayerRef = useRef<VideoPlayerRefs>(undefined);

  useEffect(() => {
    return navigation.addListener("blur", () => {
      setShowEndCard(false);
      videoPlayerRef.current?.pause();
    });
  }, [navigation]);

  // TODO: Add Endcard as additional Modal on top of VideoPlayer?

  const longClickCount = useRef(0);
  useTVRemoteEvent(event => {
    // LOGGER.debug("TV Event: ", event.eventType);
    // Skip on own overlay enabled!
    if (appSettings.ownOverlayEnabled) {
      return;
    }
    if (event.eventType === "longDown" || event.eventType === "longSelect") {
      longClickCount.current = longClickCount.current + 1;
      // Workaround as Modal Close Events are not correctly reported by RN TVOS
      if (longClickCount.current % 2 === 0) {
        longClickCount.current = 0;
        if (showEndCard) {
          setShowEndCard(false);
        } else {
          setEnded(false);
          setShowEndCard(true);
        }
      }
    }
  });

  useFocusEffect(() => {
    // Enable TV Menu Key to fix issue if video not loading
    TVEventControl.enableTVMenuKey();
  });

  if (!YTVideoInfo) {
    if (error) {
      return (
        <View style={styles.errorRoot}>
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
          />
        </View>
      );
    }

    return <VideoDetailSkeleton />;
  }

  if (!videoUrl && loading) return <VideoDetailSkeleton />;

  if (!videoUrl) {
    return (
      <View style={styles.errorRoot}>
        <ErrorState
          message={
            playbackFailureKey
              ? t(playbackFailureKey)
              : (YTVideoInfo.originalData.playability_status?.reason ??
                t("video.unavailable.message"))
          }
          onRetry={() => refresh()}
          title={t("video.unavailable.title")}
        />
      </View>
    );
  }

  const endscreen = YTVideoInfo.endscreen;

  return (
    <View style={styles.playerRoot}>
      {appSettings.ownOverlayEnabled || appSettings.vlcEnabled ? (
        <VideoPlayer
          // @ts-ignore Ignore mutable ref issue
          ref={videoPlayerRef}
          // @ts-ignore
          VideoComponent={
            appSettings.vlcEnabled ? VideoPlayerVLC : VideoPlayerNative
          }
          VideoComponentProps={{
            url: videoUrl,
            audioUrl: playbackSource?.audioUri,
            startPosition: startTime ? startTime * 1000 : undefined,
            videoInfo: YTVideoInfo.originalData,
            onPlaybackFailure: reportPlaybackFailure,
            onPlaybackActive,
            onPlaybackAdvanced,
            playbackAttemptKey,
            onPlaybackInfoUpdate: infos => {
              setPlaybackInfos({
                // Phase 4.3: expose the active source, fallback step, and
                // resolution so playback issues are visible without Xcode.
                resolution:
                  formatResolutionLabel(infos) +
                  (playbackSource
                    ? ` · ${playbackSource.label}` +
                      (playbackLadderSize > 1
                        ? ` (${playbackLadderStep}/${playbackLadderSize})`
                        : "")
                    : ""),
              });
            },
          }}
          metadata={{
            title: YTVideoInfo.title,
            author: YTVideoInfo.author?.name ?? "Unknown",
            authorID: YTVideoInfo.channel_id ?? "",
            // `channel.url` is the channel page, not an image — it was the
            // first choice here, so the avatar was never anything an Image
            // could load. The channel request carries the only thumbnail.
            authorThumbnailUrl: parsedChannel?.thumbnail?.url,
            onAuthorPress: () =>
              YTVideoInfo.channel_id &&
              navigation.navigate("ChannelScreen", {
                channelId: YTVideoInfo.channel_id,
              }),
            views: YTVideoInfo.short_views ?? "Unknown views",
            videoDate: YTVideoInfo.publishDate ?? "Unknown",
            liked: actionData?.liked,
            disliked: actionData?.disliked,
            onLike: () => {
              (actionData?.liked ? removeRating : like)().catch(LOGGER.warn);
            },
            onDislike: () => {
              (actionData?.disliked ? removeRating : dislike)().catch(
                LOGGER.warn,
              );
            },
            onSaveVideo: () => {
              YTVideoInfo?.id &&
                navigation.navigate("PlaylistManagerContextMenu", {
                  videoId: YTVideoInfo.id,
                });
            },
            onRefresh: async () => {
              refresh(
                await videoPlayerRef.current?.getCurrentPositionSeconds?.(),
              );
            },
            onShowDetails: () => {
              if (!detailModel) {
                return;
              }

              prepareSidePanel({
                videoId,
                model: detailModel,
                queueEntries: YTVideoInfo.playlist?.content ?? [],
              });
              navigation.navigate("VideoPlayerInfo");
            },
          }}
          videoID={YTVideoInfo.id}
          // The end card is a native modal above the player.
          remoteEnabled={!showEndCard}
          onProgress={data => {
            reportProgress(data.currentTime);
            trackWatchProgress(data.currentTime);
          }}
          onEnd={() => {
            setEnded(true);
            setShowEndCard(true);
            trackWatchEnded();
          }}
          bottomContainer={
            <BottomMetadata
              YTVideoInfo={YTVideoInfo}
              watchNextFeed={watchNextFeed}
              fetchMoreNextFeed={fetchNextVideoContinue}
              seek={seconds => videoPlayerRef.current?.seek(seconds)}
            />
          }
          renderEndscreen={
            endscreen
              ? ({currentTime, forced, browsing, onElementOpened}) => (
                  <VideoEndCard
                    browsing={browsing}
                    currentTime={currentTime}
                    endcard={endscreen}
                    ignoreTiming={forced}
                    onElementOpened={onElementOpened}
                  />
                )
              : undefined
          }
          endCardStartSeconds={YTVideoInfo.endscreen?.startDuration}
          subtitles={YTVideoInfo.subtitles}
          qualityTiers={YTVideoInfo.quality_tiers}
        />
      ) : (
        <VideoComponent
          url={videoUrl}
          startPositionSeconds={startTime}
          onPlaybackFailure={reportPlaybackFailure}
          onPlaybackActive={onPlaybackActive}
          onPlaybackAdvanced={onPlaybackAdvanced}
          playbackAttemptKey={playbackAttemptKey}
          videoInfo={YTVideoInfo}
          selectedTextTrack={nativeTextTrack}
          onProgress={data => {
            reportProgress(data.currentTime);
            trackWatchProgress(data.currentTime);
          }}
          onEndReached={() => {
            setEnded(true);
            setShowEndCard(true);
            trackWatchEnded();
          }}
          onPlaybackInfoUpdate={infos => {
            setPlaybackInfos({resolution: formatResolutionLabel(infos)});
          }}
        />
      )}
      <EndCard
        video={YTVideoInfo}
        visible={showEndCard}
        onCloseRequest={() => setShowEndCard(false)}
        endCard={ended}
        currentResolution={playbackInfos?.resolution}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  // Centered on the full screen, clear of the offline notice at the top that
  // otherwise covered the state's title and message.
  errorRoot: {
    flex: 1,
    justifyContent: "center",
  },
  // Letterboxing for non-16:9 videos must be black, not the theme surface
  // that would otherwise show through around the contained video.
  playerRoot: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "black",
  },
});
