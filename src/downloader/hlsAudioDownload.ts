import {File, FileMode} from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";

import {DownloadHttpError} from "@/downloader/chunkedDownload";
import {
  AdtsToM4a,
  chooseHlsAudioPlaylist,
  parseHlsAudioSegments,
} from "@/downloader/hlsAudio";
import {absolutizeHlsMaster} from "@/utils/VideoQuality";
import {
  ensureReachableGooglevideoUrl,
  failoverGooglevideoUrl,
} from "@/utils/network/googlevideoFailover";

/** A few at a time: a song has about 40 segments of 100 KB. */
const PARALLEL_SEGMENTS = 4;
/** More missing audio than rounding between playlist and frames explains. */
const MAX_MISSING_SECONDS = 2;

export interface HlsAudioDownloadOptions {
  /** URL of YouTube's HLS master playlist. */
  masterUrl: string;
  target: File;
  /** Called with the finished share from 0 to 1. */
  onProgress?: (progress: number) => void;
}

/**
 * Saves the audio of YouTube's HLS manifest as an M4A file in `target`, for
 * sessions in which the direct audio file is not served completely (see
 * `hlsAudio.ts`).
 *
 * @returns The result of the last segment, as `downloadFileInChunks` does.
 */
export async function downloadHlsAudio({
  masterUrl,
  target,
  onProgress,
}: HlsAudioDownloadOptions) {
  const master = absolutizeHlsMaster(await fetchText(masterUrl), masterUrl);
  const playlistUrl = chooseHlsAudioPlaylist(master);
  if (!playlistUrl) {
    throw new Error("The HLS manifest offers no usable audio track.");
  }
  const {urls, durationSeconds} = parseHlsAudioSegments(
    await fetchText(playlistUrl),
  );

  if (target.exists) target.delete();
  target.create();
  const muxer = new AdtsToM4a();
  let lastResult: FileSystem.FileSystemDownloadResult | undefined;
  const handle = target.open(FileMode.ReadWrite);
  try {
    await handle.writeBytes(muxer.header);
    for (let start = 0; start < urls.length; start += PARALLEL_SEGMENTS) {
      const batch = urls.slice(start, start + PARALLEL_SEGMENTS);
      // Settled, so that no segment is still being written when this fails
      // and the caller deletes the directory.
      const segments = await Promise.allSettled(
        batch.map((url, index) =>
          downloadSegment(url, new File(`${target.uri}.${index}.part`)),
        ),
      );
      for (const segment of segments) {
        if (segment.status === "rejected") throw segment.reason;
        await handle.writeBytes(muxer.append(segment.value.bytes));
        lastResult = segment.value.result;
      }
      onProgress?.((start + batch.length) / urls.length);
    }

    if (muxer.durationSeconds < durationSeconds - MAX_MISSING_SECONDS) {
      throw new Error(
        `Incomplete HLS audio: ${muxer.durationSeconds} of ${durationSeconds} seconds.`,
      );
    }
    const {index, mediaSize} = muxer.finish();
    await handle.writeBytes(index);
    handle.offset = muxer.mediaSizeOffset;
    await handle.writeBytes(mediaSize);
  } finally {
    handle.close();
  }
  return lastResult;
}

async function fetchText(url: string) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new DownloadHttpError(response.status, "an HLS playlist");
  }
  return response.text();
}

async function downloadSegment(url: string, part: File) {
  const reachableUrl = await ensureReachableGooglevideoUrl(url);
  try {
    let result: FileSystem.FileSystemDownloadResult;
    try {
      result = await FileSystem.downloadAsync(reachableUrl, part.uri);
    } catch (error) {
      // A rejected download is a connection failure, see `chunkedDownload.ts`.
      const fallback = failoverGooglevideoUrl(reachableUrl, error);
      if (!fallback) throw error;
      result = await FileSystem.downloadAsync(fallback, part.uri);
    }
    if (result.status !== 200) {
      throw new DownloadHttpError(result.status, "an HLS segment");
    }
    return {result, bytes: await part.bytes()};
  } finally {
    if (part.exists) part.delete();
  }
}
