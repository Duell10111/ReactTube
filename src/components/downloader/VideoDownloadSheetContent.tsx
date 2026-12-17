import {BottomSheetView} from "@gorhom/bottom-sheet";
import React, {useEffect, useState} from "react";
import {ActivityIndicator, StyleSheet, View} from "react-native";
import {ProgressBar} from "react-native-paper";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {useAppData} from "@/context/AppDataContext";
import {deleteVideo} from "@/downloader/DBData";
import type {
  VideoDownloadManager,
  VideoDownloadProbe,
} from "@/downloader/VideoDownloadManager";
import {DEFAULT_DOWNLOAD_QUALITY} from "@/downloader/videoDownloadModel";
import {useVideoDownloadState} from "@/hooks/downloader/useVideoDownloadState";
import {formatByteSize} from "@/hooks/watchSync/WatchLibraryProtocol";
import {useTranslation} from "@/localization";
import {AppListItem, AppText, Divider} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import Logger from "@/utils/Logger";
import {showMessage} from "@/utils/ShowFlashMessageHelper";

const LOGGER = Logger.extend("VIDEO_DOWNLOAD");

export interface VideoDownloadTarget {
  videoId: string;
  title?: string;
  thumbnailUrl?: string;
}

interface Props {
  target: VideoDownloadTarget;
  manager: VideoDownloadManager;
  onClose: () => void;
}

/**
 * Body of the download sheet. Without a download it offers the qualities with
 * their size; while downloading it pauses, resumes or cancels; once stored it
 * shows quality and size and deletes the download.
 */
export function VideoDownloadSheetContent({target, manager, onClose}: Props) {
  const {t, language} = useTranslation();
  const {theme} = useAppTheme();
  const insets = useSafeAreaInsets();
  const {appSettings, updateSettings} = useAppData();
  const {status, job, row, progress, errorCode} = useVideoDownloadState(
    target.videoId,
  );
  const [probe, setProbe] = useState<VideoDownloadProbe>();
  const [probeFailed, setProbeFailed] = useState(false);
  const [remember, setRemember] = useState(false);
  const size = (bytes: number) => formatByteSize(bytes, language);

  const needsQualities = status === "none";
  useEffect(() => {
    if (!needsQualities) return;
    let active = true;
    manager
      .probe(target.videoId)
      .then(result => {
        if (active) setProbe(result);
      })
      .catch(error => {
        LOGGER.warn(`Qualities of ${target.videoId} unavailable: `, error);
        if (active) setProbeFailed(true);
      });
    return () => {
      active = false;
    };
  }, [manager, needsQualities, target.videoId]);

  const run = (action: () => Promise<unknown>) => {
    action().catch(error => {
      LOGGER.warn("Download action failed: ", error);
      showMessage({type: "warning", message: t("downloads.toast.failed")});
    });
    onClose();
  };

  const start = (quality: number) => {
    if (remember) updateSettings({downloadQuality: quality});
    run(async () => {
      await manager.enqueue({...target, quality});
      showMessage({type: "info", message: t("downloads.toast.queued")});
    });
  };

  const preferred =
    typeof appSettings.downloadQuality === "number"
      ? appSettings.downloadQuality
      : DEFAULT_DOWNLOAD_QUALITY;
  const preselected = probe?.qualities.find(
    option => option.tier <= preferred,
  )?.tier;

  return (
    <BottomSheetView
      style={{paddingBottom: insets.bottom + theme.spacing.md}}
      testID={"video-download-sheet"}>
      <View
        style={{
          paddingHorizontal: theme.spacing.lg,
          paddingBottom: theme.spacing.md,
          gap: theme.spacing.xs,
        }}>
        <AppText variant={"titleSmall"}>{t("downloads.sheet.title")}</AppText>
        {target.title ? (
          <AppText color={"textSecondary"} numberOfLines={2} variant={"body"}>
            {target.title}
          </AppText>
        ) : null}
      </View>
      <Divider />

      {status === "none" ? (
        probe ? (
          <>
            {probe.qualities.map(option => {
              const tooLarge = option.bytes > probe.availableBytes;
              return (
                <AppListItem
                  disabled={tooLarge}
                  icon={"hd"}
                  key={option.tier}
                  onPress={() => start(option.tier)}
                  selected={option.tier === preselected}
                  subtitle={
                    tooLarge
                      ? t("downloads.sheet.notEnoughSpace")
                      : size(option.bytes)
                  }
                  title={t("downloads.sheet.quality", {tier: option.tier})}
                />
              );
            })}
            {probe.qualities.length === 0 ? (
              <AppText style={styles.message} variant={"body"}>
                {t("downloads.sheet.unavailable")}
              </AppText>
            ) : null}
            <Divider />
            <AppListItem
              icon={remember ? "check-box" : "check-box-outline-blank"}
              onPress={() => setRemember(value => !value)}
              selected={remember}
              subtitle={t("downloads.sheet.rememberHint")}
              title={t("downloads.sheet.remember")}
            />
            <AppText
              color={"textSecondary"}
              style={styles.message}
              variant={"bodySmall"}>
              {t("downloads.sheet.freeSpace", {
                size: size(probe.availableBytes),
              })}
              {"\n"}
              {t("downloads.foregroundOnly")}
            </AppText>
          </>
        ) : probeFailed ? (
          <AppText style={styles.message} variant={"body"}>
            {t("downloads.sheet.unavailable")}
          </AppText>
        ) : (
          <View style={styles.loading}>
            <ActivityIndicator color={theme.colors.textSecondary} />
            <AppText color={"textSecondary"} variant={"bodySmall"}>
              {t("downloads.sheet.loading")}
            </AppText>
          </View>
        )
      ) : null}

      {status === "queued" || status === "running" || status === "paused" ? (
        <>
          <View style={[styles.progress, {padding: theme.spacing.lg}]}>
            <AppText color={"textSecondary"} variant={"bodySmall"}>
              {status === "queued"
                ? t("downloads.state.queued")
                : status === "paused"
                  ? t("downloads.state.paused", {
                      percent: Math.floor(progress * 100),
                    })
                  : t("downloads.state.running", {
                      percent: Math.floor(progress * 100),
                      done: size((job?.bytesTotal ?? 0) * progress),
                      total: size(job?.bytesTotal ?? 0),
                    })}
            </AppText>
            <ProgressBar
              animatedValue={progress}
              color={theme.colors.mediaProgress}
            />
          </View>
          {status === "paused" ? (
            <AppListItem
              icon={"play-arrow"}
              onPress={() => run(() => manager.resume(target.videoId))}
              title={t("downloads.sheet.resume")}
            />
          ) : (
            <AppListItem
              icon={"pause"}
              onPress={() => run(() => manager.pause(target.videoId))}
              title={t("downloads.sheet.pause")}
            />
          )}
          <AppListItem
            destructive
            icon={"close"}
            onPress={() => run(() => manager.cancel(target.videoId))}
            title={t("downloads.sheet.cancel")}
          />
        </>
      ) : null}

      {status === "failed" ? (
        <>
          <AppText style={styles.message} variant={"body"}>
            {t(`downloads.error.${errorCode ?? "failed"}`)}
          </AppText>
          <AppListItem
            icon={"refresh"}
            onPress={() => run(() => manager.resume(target.videoId))}
            title={t("downloads.sheet.retry")}
          />
          <AppListItem
            destructive
            icon={"close"}
            onPress={() => run(() => manager.cancel(target.videoId))}
            title={t("downloads.sheet.cancel")}
          />
        </>
      ) : null}

      {status === "downloaded" ? (
        <>
          <AppText
            color={"textSecondary"}
            style={styles.message}
            variant={"body"}>
            {t("downloads.sheet.downloaded", {
              tier: row?.qualityHeight ?? "?",
              size: size(row?.sizeBytes ?? 0),
            })}
          </AppText>
          <AppListItem
            icon={"refresh"}
            onPress={() =>
              run(async () => {
                // Replaces a broken or outdated download in the same quality.
                const quality = row?.qualityHeight ?? preferred;
                await deleteVideo(target.videoId);
                await manager.enqueue({...target, quality});
              })
            }
            title={t("downloads.sheet.redownload")}
          />
          <AppListItem
            destructive
            icon={"delete"}
            onPress={() => run(() => deleteVideo(target.videoId))}
            title={t("downloads.sheet.delete")}
          />
        </>
      ) : null}
    </BottomSheetView>
  );
}

const styles = StyleSheet.create({
  message: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  loading: {
    alignItems: "center",
    gap: 8,
    padding: 24,
  },
  progress: {
    gap: 8,
  },
});
