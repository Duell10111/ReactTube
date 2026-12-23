import {File, FileMode} from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";

import {
  planByteRanges,
  rangeHeader,
  rangeLength,
} from "@/downloader/downloadModel";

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
      const task = FileSystem.createDownloadResumable(
        url,
        part.uri,
        {headers: {Range: rangeHeader(range)}},
        data => onProgress?.(finishedBytes + data.totalBytesWritten),
      );
      control?.setTask(task);
      let result: FileSystem.FileSystemDownloadResult | undefined;
      try {
        result = await task.downloadAsync();
      } catch (error) {
        if (control?.isStopped) throw new DownloadStoppedError();
        throw error;
      } finally {
        control?.setTask(undefined);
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
