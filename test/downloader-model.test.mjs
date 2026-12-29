import assert from "node:assert/strict";
import test from "node:test";

import {
  DOWNLOAD_CHUNK_BYTES,
  MusicDownloadError,
  chunkedProgress,
  hasMp4FileTypeBox,
  musicDownloadErrorCode,
  planByteRanges,
  rangeHeader,
  rangeLength,
} from "../src/downloader/downloadModel.ts";
import {isNetworkError} from "../src/utils/network/connectivity.ts";

test("splits a file into consecutive inclusive ranges", () => {
  assert.deepEqual(planByteRanges(25, 10), [
    {start: 0, end: 9},
    {start: 10, end: 19},
    {start: 20, end: 24},
  ]);
});

test("covers every byte exactly once for the default chunk size", () => {
  const total = 2 * DOWNLOAD_CHUNK_BYTES + 123;
  const ranges = planByteRanges(total);

  assert.equal(ranges.length, 3);
  assert.equal(
    ranges.reduce((sum, range) => sum + rangeLength(range), 0),
    total,
  );
  ranges.slice(1).forEach((range, index) => {
    assert.equal(range.start, ranges[index].end + 1);
  });
  assert.equal(ranges.at(-1).end, total - 1);
});

test("uses one range for a file smaller than a chunk", () => {
  assert.deepEqual(planByteRanges(4_000_000), [{start: 0, end: 3_999_999}]);
});

test("plans nothing for an unknown or empty size", () => {
  assert.deepEqual(planByteRanges(0), []);
  assert.deepEqual(planByteRanges(Number.NaN), []);
});

test("rejects a chunk size that would never advance", () => {
  assert.throws(() => planByteRanges(10, 0));
});

test("formats an HTTP Range header", () => {
  assert.equal(rangeHeader({start: 10, end: 19}), "bytes=10-19");
});

test("adds the running chunk to the finished bytes and clamps", () => {
  assert.equal(chunkedProgress(10, 5, 20), 0.75);
  assert.equal(chunkedProgress(20, 5, 20), 1);
  assert.equal(chunkedProgress(0, 0, 0), 0);
});

test("recognizes an MP4 file type box", () => {
  const header = Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0, 0]);
  assert.equal(hasMp4FileTypeBox(header), true);
});

test("rejects other headers and too short reads", () => {
  const html = new TextEncoder().encode("<!DOCTYPE html>");
  assert.equal(hasMp4FileTypeBox(html), false);
  assert.equal(hasMp4FileTypeBox(Uint8Array.from([0, 0, 0, 24])), false);
});

test("tells the user why a music download failed", () => {
  const code = error => musicDownloadErrorCode(error, isNetworkError);
  const capped = new MusicDownloadError("incompleteSource", "partial file");
  assert.equal(code(capped), "incompleteSource");
  // The error after the last attempt keeps the reason of that attempt.
  assert.equal(
    code(new MusicDownloadError(code(capped), "two attempts")),
    "incompleteSource",
  );
  assert.equal(code(new TypeError("Network request failed")), "network");
  assert.equal(code(new Error("Server returned HTTP 403.")), "failed");
  assert.equal(code(undefined), "failed");
});
