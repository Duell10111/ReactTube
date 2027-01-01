import {BottomSheetScrollView} from "@gorhom/bottom-sheet";
import {NativeStackScreenProps} from "@react-navigation/native-stack";
import React, {useState} from "react";
import {Image, ScrollView, StyleSheet, View} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {AirPlayButton} from "@/components/airplay/AirPlayButton";
import {SleepTimerOptions} from "@/components/general/SleepTimerOptions";
import {MusicBottomPlayerBar} from "@/components/music/MusicBottomPlayerBar";
import {MusicPlayerActionButton} from "@/components/music/player/MusicPlayerActionButton";
import {MusicPlayerLyricsTab} from "@/components/music/player/MusicPlayerLyricsTab";
import {MusicPlayerPlayerButtons} from "@/components/music/player/MusicPlayerPlayerButtons";
import {MusicPlayerPlaylistList} from "@/components/music/player/MusicPlayerPlaylistList";
import {MusicPlayerRelatedTab} from "@/components/music/player/MusicPlayerRelatedTab";
import {MusicPlayerSlider} from "@/components/music/player/MusicPlayerSlider";
import {MusicPlayerTitle} from "@/components/music/player/MusicPlayerTitle";
import {MusicVideoSurface} from "@/components/music/player/MusicVideoSurface";
import {
  type CoverSize,
  fitCover,
  getCoverAspectRatio,
} from "@/components/music/player/musicPlayerCoverModel";
import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import {usePlaylistManagerContext} from "@/context/PlaylistManagerContext";
import useMusicDownload from "@/hooks/downloader/useMusicDownload";
import {useSleepTimer} from "@/hooks/general/useSleepTimer";
import useMusicVideoSource from "@/hooks/music/useMusicVideoSource";
import usePhoneOrientationLocker from "@/hooks/ui/usePhoneOrientationLocker";
import {useTranslation} from "@/localization";
import {RootStackParamList} from "@/navigation/RootStackNavigator";
import {AppText, Chip, ErrorState} from "@/ui/components";
import {SheetPanel} from "@/ui/patterns";
import {useAppTheme} from "@/ui/theme";

type Tab = "Playlist" | "Lyrics" | "Related";

const VIDEO_ASPECT_RATIO = 16 / 9;

type Props = NativeStackScreenProps<RootStackParamList, "MusicPlayerScreen">;

export function MusicPlayerScreen({navigation}: Props) {
  const {bottom} = useSafeAreaInsets();
  const {currentItem, playbackError, retryPlayback, videoMode, setVideoMode} =
    useMusikPlayerContext();
  const videoSource = useMusicVideoSource(currentItem);
  const downloadMusic = useMusicDownload();
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  const {label: sleepTimerLabel} = useSleepTimer("song");
  const [sleepTimerOpen, setSleepTimerOpen] = useState(false);
  const [openTab, setOpenTab] = useState<Tab>();
  const [coverArea, setCoverArea] = useState<CoverSize>({width: 0, height: 0});
  const coverSize = fitCover(
    coverArea,
    getCoverAspectRatio(currentItem?.thumbnailImage),
  );

  const {save} = usePlaylistManagerContext();
  const showVideo = Boolean(currentItem && videoSource.videoId && videoMode);
  // Music videos are 16:9; the player letterboxes anything else inside.
  const videoSize = fitCover(coverArea, VIDEO_ASPECT_RATIO);

  usePhoneOrientationLocker();

  if (openTab) {
    return (
      <View
        style={[
          styles.container,
          {backgroundColor: theme.colors.background, paddingBottom: bottom},
        ]}>
        <MusicBottomPlayerBar onPressOverride={() => setOpenTab(undefined)} />
        {openTab === "Playlist" ? (
          <MusicPlayerPlaylistList />
        ) : openTab === "Lyrics" ? (
          <MusicPlayerLyricsTab />
        ) : (
          <MusicPlayerRelatedTab />
        )}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        {backgroundColor: theme.colors.background, paddingBottom: bottom},
      ]}>
      <View
        style={[
          styles.modePicker,
          {gap: theme.spacing.sm, marginTop: theme.spacing.lg},
        ]}>
        <Chip
          label={t("music.song")}
          onPress={() => setVideoMode(false)}
          selected={!showVideo}
        />
        <Chip
          disabled={!videoSource.videoId}
          label={t("music.video")}
          onPress={() => setVideoMode(true)}
          selected={showVideo}
        />
      </View>
      <View
        onLayout={event => {
          const {width, height} = event.nativeEvent.layout;
          setCoverArea(previous =>
            previous.width === width && previous.height === height
              ? previous
              : {width, height},
          );
        }}
        style={[
          styles.coverContainer,
          {
            marginHorizontal: theme.spacing.lg,
            marginVertical: theme.spacing.xl,
          },
        ]}>
        {showVideo && currentItem && videoSource.videoId && videoSize ? (
          <View
            style={[
              videoSize,
              styles.videoFrame,
              {borderRadius: theme.radii.card},
            ]}>
            {/* One surface per track: a new track starts a fresh video session. */}
            <MusicVideoSurface
              key={`${currentItem.id}:${videoSource.videoId}`}
              track={currentItem}
              videoDurationSeconds={videoSource.durationSeconds}
              videoId={videoSource.videoId}
            />
          </View>
        ) : coverSize ? (
          <Image
            style={[coverSize, {borderRadius: theme.radii.card}]}
            source={{uri: currentItem?.thumbnailImage.url}}
            resizeMode={"cover"}
          />
        ) : null}
      </View>
      <View
        style={[
          styles.bottomContainer,
          {
            gap: theme.spacing.sm,
            paddingHorizontal: theme.spacing.sm,
            paddingBottom: theme.spacing.sm,
          },
        ]}>
        <MusicPlayerTitle />
        {playbackError ? (
          <ErrorState
            message={playbackError.message}
            onRetry={retryPlayback}
            title={
              playbackError.code === "network"
                ? t("music.error.network.title")
                : undefined
            }
          />
        ) : null}
        <MusicPlayerSlider />
        {/* Scrolls horizontally when the actions do not fit the device width. */}
        <ScrollView
          horizontal
          alwaysBounceHorizontal={false}
          showsHorizontalScrollIndicator={false}
          style={styles.buttonScroller}
          contentContainerStyle={[
            styles.buttonContainer,
            {gap: theme.spacing.sm},
          ]}>
          <MusicPlayerActionButton
            iconName={"playlist-add"}
            iconType={"material"}
            title={t("common.save")}
            onPress={() => {
              if (currentItem) {
                save([currentItem.id]);
              }
            }}
          />
          <MusicPlayerActionButton
            iconName={"download"}
            iconType={"antdesign"}
            title={t("video.action.download")}
            onPress={() => {
              if (currentItem) {
                downloadMusic(currentItem.id);
              }
            }}
          />
          <MusicPlayerActionButton
            iconName={"bedtime"}
            iconType={"material"}
            title={
              sleepTimerLabel
                ? `${t("sleepTimer.title")} · ${sleepTimerLabel}`
                : t("sleepTimer.title")
            }
            onPress={() => setSleepTimerOpen(true)}
          />
          <MusicPlayerActionButton
            iconName={"user"}
            iconType={"antdesign"}
            title={t("music.author")}
            onPress={() => {
              const id = currentItem?.channel_id ?? currentItem?.channel?.id;
              if (id) {
                navigation.navigate("MusicChannelScreen", {artistId: id});
              }
            }}
          />
        </ScrollView>
        <MusicPlayerPlayerButtons />
        <View style={styles.bottomActionsContainer}>
          <AppText
            accessibilityRole={"button"}
            style={styles.bottomActionTextStyle}
            onPress={() => setOpenTab("Playlist")}>
            {t("music.queue")}
          </AppText>
          <AppText
            accessibilityRole={"button"}
            style={styles.bottomActionTextStyle}
            onPress={() => setOpenTab("Lyrics")}>
            {t("music.lyrics")}
          </AppText>
          <AppText
            accessibilityRole={"button"}
            style={styles.bottomActionTextStyle}
            onPress={() => setOpenTab("Related")}>
            {t("music.related")}
          </AppText>
          {/* Lists speakers first; a music video still goes to an Apple TV. */}
          <AirPlayButton
            activeColor={theme.colors.brand}
            color={theme.colors.textPrimary}
            size={32}
            testID={"music-airplay-button"}
          />
        </View>
      </View>
      <SheetPanel
        onClose={() => setSleepTimerOpen(false)}
        open={sleepTimerOpen}
        title={t("sleepTimer.title")}>
        <BottomSheetScrollView
          contentContainerStyle={{paddingBottom: bottom + theme.spacing.xl}}>
          <SleepTimerOptions
            itemKind={"song"}
            onChosen={() => setSleepTimerOpen(false)}
          />
        </BottomSheetScrollView>
      </SheetPanel>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  modePicker: {
    alignSelf: "center",
    flexDirection: "row",
  },
  coverContainer: {
    // Takes whatever height the controls leave; the cover is fitted inside.
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  videoFrame: {
    overflow: "hidden",
  },
  bottomContainer: {
    marginHorizontal: 5,
  },
  buttonScroller: {
    // ScrollView grows by default, which would steal height in the column.
    flexGrow: 0,
  },
  buttonContainer: {
    minHeight: 50,
    alignItems: "center",
    paddingVertical: 10,
  },
  bottomActionsContainer: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-evenly",
  },
  bottomActionTextStyle: {
    textAlign: "center",
  },
});
