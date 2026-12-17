import {Image} from "expo-image";
import React from "react";
import {StyleSheet, View} from "react-native";
import {ProgressBar} from "react-native-paper";

import {useDownloaderContext} from "@/context/DownloaderContext";
import type {DownloadJob} from "@/downloader/schema";
import {useVideoDownloadState} from "@/hooks/downloader/useVideoDownloadState";
import {formatByteSize} from "@/hooks/watchSync/WatchLibraryProtocol";
import {useTranslation} from "@/localization";
import {AppIconButton, AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import Logger from "@/utils/Logger";

const LOGGER = Logger.extend("VIDEO_DOWNLOAD");

/** One video in the download queue, with its controls. */
export function VideoDownloadJobItem({job}: {job: DownloadJob}) {
  const {theme} = useAppTheme();
  const {t, language} = useTranslation();
  const {videoDownloads} = useDownloaderContext();
  const {status, progress, errorCode} = useVideoDownloadState(job.videoId);
  const percent = Math.floor(progress * 100);
  const size = (bytes: number) => formatByteSize(bytes, language);
  const act = (action?: Promise<unknown>) =>
    action?.catch(error => LOGGER.warn("Download action failed: ", error));

  const stateText =
    status === "running"
      ? t("downloads.state.running", {
          percent,
          done: size(job.bytesTotal * progress),
          total: size(job.bytesTotal),
        })
      : status === "paused"
        ? t("downloads.state.paused", {percent})
        : status === "failed"
          ? t(`downloads.error.${errorCode ?? "failed"}`)
          : t("downloads.state.queued");

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.colors.surface,
          borderColor: theme.colors.divider,
          borderRadius: theme.radii.control,
          gap: theme.spacing.sm,
          padding: theme.spacing.md,
        },
      ]}
      testID={`video-download-job-${job.videoId}`}>
      <View style={[styles.row, {gap: theme.spacing.md}]}>
        <Image
          accessibilityIgnoresInvertColors
          contentFit={"cover"}
          source={job.thumbnailUrl ? {uri: job.thumbnailUrl} : undefined}
          style={[
            styles.thumbnail,
            {
              backgroundColor: theme.colors.surfaceRaised,
              borderRadius: theme.radii.card,
            },
          ]}
        />
        <View style={styles.text}>
          <AppText numberOfLines={2}>{job.title ?? job.videoId}</AppText>
          <AppText
            color={status === "failed" ? "error" : "textSecondary"}
            numberOfLines={2}
            variant={"bodySmall"}>
            {stateText}
          </AppText>
        </View>
        {status === "running" || status === "queued" ? (
          <AppIconButton
            accessibilityLabel={t("downloads.sheet.pause")}
            icon={"pause"}
            onPress={() => act(videoDownloads?.pause(job.videoId))}
          />
        ) : (
          <AppIconButton
            accessibilityLabel={
              status === "failed"
                ? t("downloads.sheet.retry")
                : t("downloads.sheet.resume")
            }
            icon={status === "failed" ? "refresh" : "play-arrow"}
            onPress={() => act(videoDownloads?.resume(job.videoId))}
          />
        )}
        <AppIconButton
          accessibilityLabel={t("downloads.sheet.cancel")}
          icon={"close"}
          onPress={() => act(videoDownloads?.cancel(job.videoId))}
        />
      </View>
      <ProgressBar
        animatedValue={progress}
        color={theme.colors.mediaProgress}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  thumbnail: {
    width: 96,
    aspectRatio: 16 / 9,
  },
  text: {
    flex: 1,
  },
});
