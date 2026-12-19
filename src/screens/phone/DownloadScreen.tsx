import {CompositeScreenProps} from "@react-navigation/native";
import {NativeStackScreenProps} from "@react-navigation/native-stack";
import {Paths} from "expo-file-system";
import React, {useCallback, useEffect, useState} from "react";
import {FlatList, ListRenderItem, StyleSheet, View} from "react-native";

import {DownloadListItem} from "@/components/downloader/DownloadListItem";
import {useWatchLibrary} from "@/context/WatchLibraryContext";
import {useDownloadLibrary} from "@/downloader/DBData";
import {VideoData} from "@/extraction/Types";
import {formatByteSize} from "@/hooks/watchSync/WatchLibraryProtocol";
import {useTranslation} from "@/localization";
import {RootBottomTabParamList} from "@/navigation/BottomTabBarNavigator";
import {RootStackParamList} from "@/navigation/RootStackNavigator";
import {AppIconButton, AppText, Chip, EmptyState} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

type Props = CompositeScreenProps<
  NativeStackScreenProps<RootStackParamList, "Home">,
  NativeStackScreenProps<RootBottomTabParamList, "Download">
>;

type Segment = "videos" | "music";

export function DownloadScreen({navigation}: Props) {
  const library = useDownloadLibrary();
  const [segment, setSegment] = useState<Segment>("videos");
  const {t, language} = useTranslation();
  const {theme} = useAppTheme();
  const {available: watchAvailable} = useWatchLibrary();

  useEffect(() => {
    navigation.setOptions({
      // Transfers to the watch live in the Apple Watch screen.
      headerLeft: watchAvailable
        ? () => (
            <AppIconButton
              accessibilityLabel={t("watchLibrary.transfersAction")}
              icon={"watch"}
              onPress={() =>
                navigation.navigate("WatchLibraryScreen", {tab: "transfers"})
              }
            />
          )
        : undefined,
      headerRight: () => (
        <AppIconButton
          accessibilityLabel={t("downloads.activeAction")}
          icon={"downloading"}
          onPress={() => navigation.navigate("ActiveDownloadScreen")}
        />
      ),
    });
  }, [navigation, t, watchAvailable]);

  const kind = segment === "videos" ? "video" : "audio";
  const renderItem = useCallback<ListRenderItem<VideoData>>(
    ({item}) => <DownloadListItem data={item} kind={kind} />,
    [kind],
  );
  const data = segment === "videos" ? library.videos : library.music;

  return (
    <FlatList
      ListHeaderComponent={
        <View style={[styles.header, {gap: theme.spacing.sm}]}>
          <View style={[styles.segments, {gap: theme.spacing.sm}]}>
            <Chip
              label={t("downloads.segment.videos")}
              onPress={() => setSegment("videos")}
              selected={segment === "videos"}
            />
            <Chip
              label={t("downloads.segment.music")}
              onPress={() => setSegment("music")}
              selected={segment === "music"}
            />
          </View>
          {segment === "videos" ? (
            <AppText color={"textSecondary"} variant={"bodySmall"}>
              {t("downloads.summary", {
                used: formatByteSize(library.videoBytes, language),
                free: formatByteSize(Paths.availableDiskSpace, language),
              })}
            </AppText>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        segment === "videos" ? (
          <EmptyState
            message={t("downloads.empty.videos.message")}
            title={t("downloads.empty.videos.title")}
          />
        ) : (
          <EmptyState
            message={t("downloads.empty.music.message")}
            title={t("downloads.empty.music.title")}
          />
        )
      }
      contentContainerStyle={{
        flexGrow: 1,
        gap: theme.spacing.xs,
        padding: theme.spacing.md,
      }}
      data={data}
      keyExtractor={item => item.id}
      renderItem={renderItem}
    />
  );
}

const styles = StyleSheet.create({
  header: {
    paddingBottom: 8,
  },
  segments: {
    flexDirection: "row",
  },
});
