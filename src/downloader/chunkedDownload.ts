import {File, FileMode} from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";

import {
  planByteRanges,
  rangeHeader,
  rangeLength,
} from "@/downloader/downloadModel";
import {
  ensureReachableGooglevideoUrl,
  failoverGooglevideoUrl,
} from "@/utils/network/googlevideoFailover";

/** The server answered with an unexpected HTTP status. */
export class DownloadHttpError extends Error {
  constructor(
    readonly status: number,
    range: string,
  ) {
    super(`Server returned HTTP ${status} for ${range}.`);
    this.name = "DownloadHttpError";
  }
}

/** The download was paused or cancelled through its `DownloadControl`. */
export class DownloadStoppedError extends Error {
  constructor() {
    super("Download was stopped.");
    this.name = "DownloadStoppedError";
  }
}

/**
 * Lets the owner stop a running chunked download. Stopping cancels the
 * running chunk; the bytes already appended to the target stay, so the next
 * run continues from the file size.
 */
export class DownloadControl {
  private task: FileSystem.DownloadResumable | undefined;
  private stopped = false;

  get isStopped() {
    return this.stopped;
  }

  stop() {
    this.stopped = true;
    this.task?.cancelAsync().catch(() => {});
  }

  /** @internal */
  setTask(task: FileSystem.DownloadResumable | undefined) {
    this.task = task;
  }
}

export interface ChunkedDownloadOptions {
  url: string;
  target: File;
  totalBytes: number;
  /** Bytes already in `target`; the download continues behind them. */
  startOffset?: number;
  control?: DownloadControl;
  /** Called with the bytes of the file that are done, also within a chunk. */
  onProgress?: (bytesDone: number) => void;
}

/**
 * Downloads `url` into `target` as consecutive `Range` requests and appends
 * each finished chunk. googlevideo throttles a single request for a whole file
 * to roughly playback speed, while 10 MB ranges arrive at line speed (see
 * `DOWNLOAD_CHUNK_BYTES`).
 *
 * The URL is moved to the fallback node when its edge node is unreachable
 * (see `googlevideoHosts.ts`): before the first chunk after a probe, and once
 * per chunk after a connection error, keeping the bytes already written.
 *
 * @returns The result of the last chunk, so callers can check the status and
 *   content type as for a single download.
 */
export async function downloadFileInChunks({
  url,
  target,
  totalBytes,
  startOffset = 0,
  control,
  onProgress,
}: ChunkedDownloadOptions) {
  const part = new File(`${target.uri}.part`);
  if (startOffset <= 0 || !target.exists) {
    if (target.exists) target.delete();
    target.create();
    startOffset = 0;
  }

  let currentUrl = await ensureReachableGooglevideoUrl(url);
  let finishedBytes = startOffset;
  let lastResult: FileSystem.FileSystemDownloadResult | undefined;
  const handle = target.open(FileMode.Append);
  try {
    const ranges = planByteRanges(totalBytes).filter(
      range => range.end >= startOffset,
    );
    for (const planned of ranges) {
      const range = {
        start: Math.max(planned.start, startOffset),
        end: planned.end,
      };
      if (control?.isStopped) throw new DownloadStoppedError();
      if (part.exists) part.delete();

      const expectedBytes = rangeLength(range);
      let result: FileSystem.FileSystemDownloadResult | undefined;
      let switchedNode = false;
      for (;;) {
        const task = FileSystem.createDownloadResumable(
          currentUrl,
          part.uri,
          {headers: {Range: rangeHeader(range)}},
          data => onProgress?.(finishedBytes + data.totalBytesWritten),
        );
        control?.setTask(task);
        try {
          result = await task.downloadAsync();
          break;
        } catch (error) {
          if (control?.isStopped) throw new DownloadStoppedError();
          // A rejected download is a connection failure; HTTP errors resolve
          // with their status and are handled below.
          const fallback = switchedNode
            ? undefined
            : failoverGooglevideoUrl(currentUrl, error);
          if (!fallback) throw error;
          switchedNode = true;
          currentUrl = fallback;
          if (part.exists) part.delete();
        } finally {
          control?.setTask(undefined);
        }
      }
      if (!result || control?.isStopped) throw new DownloadStoppedError();

      // A server that ignores Range answers 200 with the whole file; that is
      // only acceptable when this one chunk is the whole file.
      const wholeFile = result.status === 200 && expectedBytes === totalBytes;
      if (result.status !== 206 && !wholeFile) {
        throw new DownloadHttpError(result.status, rangeHeader(range));
      }

      const bytes = await part.bytes();
      if (bytes.length !== expectedBytes) {
        throw new Error(
          `Incomplete chunk ${rangeHeader(range)}: ${bytes.length} of ${expectedBytes} bytes.`,
        );
      }
      await handle.writeBytes(bytes);
      finishedBytes += expectedBytes;
      onProgress?.(finishedBytes);
      lastResult = result;
    }
  } finally {
    handle.close();
    if (part.exists) part.delete();
  }
  return lastResult;
}
