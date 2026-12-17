import {useEffect, useMemo, useState} from "react";
import {DeviceEventEmitter} from "react-native";

import {
  useDownloadJobs,
  useVideoRow,
} from "@/downloader/DownloadDatabaseOperations";
import {
  downloadErrorCode,
  videoDownloadStatus,
} from "@/downloader/videoDownloadModel";
import {getVideoDownloadEventUpdate} from "@/hooks/downloader/useDownloadProcessor";

/**
 * The video download of one video as the UI shows it: queue state, live
 * progress (0–1) and, once stored, quality and size.
 */
export function useVideoDownloadState(videoId: string | undefined) {
  const jobs = useDownloadJobs();
  const row = useVideoRow(videoId);
  const job = useMemo(
    () => jobs.find(candidate => candidate.videoId === videoId),
    [jobs, videoId],
  );
  const [liveProgress, setLiveProgress] = useState<number>();

  useEffect(() => {
    setLiveProgress(undefined);
    if (!videoId) return;
    const subscription = DeviceEventEmitter.addListener(
      getVideoDownloadEventUpdate(videoId),
      (value: number) => setLiveProgress(value >= 0 ? value : undefined),
    );
    return () => subscription.remove();
  }, [videoId]);

  const status = videoDownloadStatus(job, row);
  const storedProgress =
    job && job.bytesTotal > 0 ? job.bytesDone / job.bytesTotal : 0;
  return {
    status,
    job,
    row: status === "downloaded" ? row : undefined,
    progress:
      status === "running"
        ? (liveProgress ?? storedProgress)
        : status === "downloaded"
          ? 1
          : storedProgress,
    errorCode:
      job?.state === "failed" ? downloadErrorCode(job.error) : undefined,
  };
}
