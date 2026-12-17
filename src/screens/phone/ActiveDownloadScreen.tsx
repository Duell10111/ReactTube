import {useCallback, useEffect, useMemo, useState} from "react";
import {FlatList, ListRenderItem} from "react-native";

import ActiveDownloadListItem from "@/components/downloader/ActiveDownloadListItem";
import {VideoDownloadJobItem} from "@/components/downloader/VideoDownloadJobItem";
import {useDownloaderContext} from "@/context/DownloaderContext";
import {useDownloadJobs} from "@/downloader/DownloadDatabaseOperations";
import type {DownloadJob} from "@/downloader/schema";
import {DownloadObject} from "@/hooks/downloader/useDownloadProcessor";
import {useTranslation} from "@/localization";
import {AppText, EmptyState} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";

export function ActiveDownloadScreen() {
  const {currentDownloads} = useDownloaderContext();
  const [activeDownloads, setActiveDownloads] = useState<DownloadObject[]>([]);
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const jobs = useDownloadJobs();

  useEffect(() => {
    setActiveDownloads(Object.values(currentDownloads.current));
    const interval = setInterval(() => {
      setActiveDownloads(Object.values(currentDownloads.current));
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  // Video jobs first (they persist and can be paused), then the music
  // downloads running in memory.
  const items = useMemo<ActiveItem[]>(
    () => [
      ...jobs.map(job => ({type: "video" as const, job})),
      ...activeDownloads.map(download => ({type: "music" as const, download})),
    ],
    [activeDownloads, jobs],
  );

  const renderItem = useCallback<ListRenderItem<ActiveItem>>(({item}) => {
    return item.type === "video" ? (
      <VideoDownloadJobItem job={item.job} />
    ) : (
      <ActiveDownloadListItem download={item.download} />
    );
  }, []);

  return (
    <FlatList
      ListEmptyComponent={
        <EmptyState
          message={t("downloads.active.empty.message")}
          title={t("downloads.active.empty.title")}
        />
      }
      contentContainerStyle={{
        flexGrow: 1,
        gap: theme.spacing.sm,
        padding: theme.spacing.md,
      }}
      ListHeaderComponent={
        jobs.length > 0 ? (
          <AppText color={"textSecondary"} variant={"bodySmall"}>
            {t("downloads.foregroundOnly")}
          </AppText>
        ) : undefined
      }
      data={items}
      keyExtractor={item =>
        item.type === "video" ? `video-${item.job.videoId}` : item.download.id
      }
      renderItem={renderItem}
    />
  );
}

type ActiveItem =
  | {type: "video"; job: DownloadJob}
  | {type: "music"; download: DownloadObject};
