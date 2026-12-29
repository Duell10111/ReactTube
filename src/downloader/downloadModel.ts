/**
 * Pure helpers for media downloads, kept free of native modules so they can be
 * tested in Node.
 */

/**
 * Size of one `Range` request.
 *
 * googlevideo throttles a single request for a whole file to roughly playback
 * speed (measured 2026-12-11: about 32 KB/s for an audio file, about 0.4 MB/s
 * for 720p video), while 10 MB ranges of the same URL arrive at full line
 * speed (11–13 MB/s). See docs/plans/VIDEO_DOWNLOADS_PLAN.md §3.1.
 */
export const DOWNLOAD_CHUNK_BYTES = 10 * 1024 * 1024;

/** A reason worth telling the user; the message stays a diagnostic detail. */
export type MusicDownloadErrorCode =
  | "alreadyRunning"
  /** YouTube only serves the beginning of the file in this session. */
  | "incompleteSource"
  | "network"
  | "failed";

export class MusicDownloadError extends Error {
  readonly code: MusicDownloadErrorCode;

  constructor(code: MusicDownloadErrorCode, message: string) {
    super(message);
    this.name = "MusicDownloadError";
    this.code = code;
  }
}

/** The reason of a failed music download, for the message shown to the user. */
export function musicDownloadErrorCode(
  error: unknown,
  isNetworkError: (error: unknown) => boolean,
): MusicDownloadErrorCode {
  if (error instanceof MusicDownloadError) return error.code;
  return isNetworkError(error) ? "network" : "failed";
}

export interface ByteRange {
  /** First byte, inclusive. */
  start: number;
  /** Last byte, inclusive, as in an HTTP `Range` header. */
  end: number;
}

/** Splits a file of `totalBytes` into consecutive inclusive byte ranges. */
export function planByteRanges(
  totalBytes: number,
  chunkBytes = DOWNLOAD_CHUNK_BYTES,
): ByteRange[] {
  if (!Number.isFinite(totalBytes) || totalBytes <= 0) {
    return [];
  }
  if (!Number.isFinite(chunkBytes) || chunkBytes <= 0) {
    throw new Error(`Invalid chunk size: ${chunkBytes}`);
  }

  const ranges: ByteRange[] = [];
  for (let start = 0; start < totalBytes; start += chunkBytes) {
    ranges.push({start, end: Math.min(start + chunkBytes, totalBytes) - 1});
  }
  return ranges;
}

export function rangeHeader(range: ByteRange) {
  return `bytes=${range.start}-${range.end}`;
}

export function rangeLength(range: ByteRange) {
  return range.end - range.start + 1;
}

/**
 * Overall progress from finished bytes plus the share of the running chunk.
 * Clamped to 0–1 so a server reporting odd sizes cannot overshoot the bar.
 */
export function chunkedProgress(
  finishedBytes: number,
  runningBytes: number,
  totalBytes: number,
) {
  if (totalBytes <= 0) {
    return 0;
  }
  return Math.min(1, Math.max(0, (finishedBytes + runningBytes) / totalBytes));
}

/** An MP4/M4A file starts with a box whose type (bytes 4–7) is `ftyp`. */
export function hasMp4FileTypeBox(header: Uint8Array) {
  return (
    header.length >= 8 && String.fromCharCode(...header.slice(4, 8)) === "ftyp"
  );
}
