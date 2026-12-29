import assert from "node:assert/strict";
import test from "node:test";

import {AUDIO_PLAYBACK_RESOLVER_PROFILE} from "../src/utils/PlaybackClientProfiles.ts";
import {audioSourceToMediaItem} from "../src/utils/music/MediaItemAdapter.ts";
import {
  getDragOverlayTop,
  getNextPlaylistItem,
  getPreviousPlaylistItem,
  getQueueDropIndex,
  insertAfterCurrent,
  moveQueueItem,
  removeQueueItem,
  shouldRepeatCurrent,
  shufflePlaylistAfterCurrent,
} from "../src/utils/music/PlaylistPlayback.ts";

const track = {
  id: "track-1",
  title: "A track",
  author: {id: "artist-1", name: "An artist"},
  thumbnailImage: {
    url: "https://example.test/cover.jpg",
    width: 512,
    height: 512,
  },
  durationSeconds: 321,
};

test("maps a resolved direct source to an RNTP MediaItem", () => {
  const expires = new Date("2030-01-01T00:00:00.000Z");
  const item = audioSourceToMediaItem(track, {
    kind: "direct",
    url: "https://example.test/audio.m4a",
    mimeType: "audio/mp4",
    client: "VISIONOS",
    expires,
    formatItag: 140,
  });

  assert.deepEqual(item, {
    mediaId: "track-1",
    url: "https://example.test/audio.m4a",
    title: "A track",
    artist: "An artist",
    artworkUrl: "https://example.test/cover.jpg",
    duration: 321,
    endPosition: 321,
    mimeType: "audio/mp4",
    extras: {
      sourceKind: "direct",
      client: "VISIONOS",
      expiresAt: expires.getTime(),
      formatItag: 140,
    },
  });
});

test("does not clip the YouTube HLS fallback to metadata duration", () => {
  const item = audioSourceToMediaItem(track, {
    kind: "youtube-hls",
    url: "https://example.test/audio.m3u8",
    mimeType: "application/x-mpegURL",
  });

  assert.equal(item.endPosition, undefined);
  assert.equal(item.extras.sourceKind, "youtube-hls");
});

test("selects previous, next and repeat-all playlist items", () => {
  const items = [{id: "a"}, {id: "b"}, {id: "c"}];

  assert.equal(getPreviousPlaylistItem(items, "b")?.id, "a");
  assert.equal(getPreviousPlaylistItem(items, "a"), undefined);
  assert.equal(getNextPlaylistItem(items, "b", undefined)?.id, "c");
  assert.equal(getNextPlaylistItem(items, "c", undefined), undefined);
  assert.equal(getNextPlaylistItem(items, "c", "RepeatAll")?.id, "a");
  assert.equal(getNextPlaylistItem(items, "missing", "RepeatAll"), undefined);
  assert.equal(shouldRepeatCurrent("RepeatOne"), true);
  assert.equal(shouldRepeatCurrent("RepeatAll"), false);
});

test("shuffle preserves history and only rearranges up-next", () => {
  const items = [{id: "a"}, {id: "b"}, {id: "c"}, {id: "d"}];
  const result = shufflePlaylistAfterCurrent(items, "b", tail =>
    [...tail].reverse(),
  );

  assert.deepEqual(
    result.map(item => item.id),
    ["a", "b", "d", "c"],
  );
  assert.deepEqual(
    items.map(item => item.id),
    ["a", "b", "c", "d"],
  );
});

test("audio resolver stays anonymous and has a client fallback ladder", () => {
  const clients = new Set([
    ...AUDIO_PLAYBACK_RESOLVER_PROFILE.clients,
    ...AUDIO_PLAYBACK_RESOLVER_PROFILE.clientsFallback,
  ]);

  assert.equal(AUDIO_PLAYBACK_RESOLVER_PROFILE.profile, "audio");
  assert.equal(AUDIO_PLAYBACK_RESOLVER_PROFILE.skipAuth, true);
  assert.equal(AUDIO_PLAYBACK_RESOLVER_PROFILE.clients[0], "VISIONOS");
  assert.ok(clients.size > 1, "audio resolution must not use one fixed client");
  assert.ok(AUDIO_PLAYBACK_RESOLVER_PROFILE.clientsFallback.length > 1);
});

const queue = ["a", "b", "c", "d"].map(id => ({id}));
const ids = items => items.map(item => item.id);

test("moves a queue entry up and down", () => {
  assert.deepEqual(ids(moveQueueItem(queue, 3, 1)), ["a", "d", "b", "c"]);
  assert.deepEqual(ids(moveQueueItem(queue, 0, 3)), ["b", "c", "d", "a"]);
});

test("keeps the queue when a move falls outside of it", () => {
  assert.deepEqual(ids(moveQueueItem(queue, 1, 1)), ["a", "b", "c", "d"]);
  assert.deepEqual(ids(moveQueueItem(queue, 4, 0)), ["a", "b", "c", "d"]);
  assert.deepEqual(ids(moveQueueItem(queue, 0, -1)), ["a", "b", "c", "d"]);
});

test("removes a queue entry but never the playing track", () => {
  assert.deepEqual(ids(removeQueueItem(queue, "c", "b")), ["a", "b", "d"]);
  assert.deepEqual(ids(removeQueueItem(queue, "b", "b")), ["a", "b", "c", "d"]);
  assert.deepEqual(ids(removeQueueItem(queue, "x", "b")), ["a", "b", "c", "d"]);
});

test("puts a new track right after the playing one", () => {
  assert.deepEqual(ids(insertAfterCurrent(queue, {id: "x"}, "b")), [
    "a",
    "b",
    "x",
    "c",
    "d",
  ]);
});

test("moves a queued track after the playing one instead of duplicating it", () => {
  assert.deepEqual(ids(insertAfterCurrent(queue, {id: "d"}, "a")), [
    "a",
    "d",
    "b",
    "c",
  ]);
  // An earlier, already played entry moves forward as well.
  assert.deepEqual(ids(insertAfterCurrent(queue, {id: "a"}, "c")), [
    "b",
    "c",
    "a",
    "d",
  ]);
});

test("leaves the queue alone when the playing track is played next", () => {
  assert.deepEqual(ids(insertAfterCurrent(queue, {id: "b"}, "b")), [
    "a",
    "b",
    "c",
    "d",
  ]);
});

test("queues at the front without a known playing track", () => {
  assert.deepEqual(ids(insertAfterCurrent(queue, {id: "x"}, undefined)), [
    "x",
    "a",
    "b",
    "c",
    "d",
  ]);
});

test("maps a dragged row's center to the row it lands on", () => {
  assert.equal(getQueueDropIndex(36, 72, 4), 0);
  assert.equal(getQueueDropIndex(72 * 2 + 10, 72, 4), 2);
  assert.equal(getQueueDropIndex(-40, 72, 4), 0);
  assert.equal(getQueueDropIndex(72 * 10, 72, 4), 3);
  assert.equal(getQueueDropIndex(100, 72, 0), 0);
});

test("keeps a dragged row inside the visible list", () => {
  // Row 5 of a list scrolled by 100 points, dragged up by 150.
  assert.equal(getDragOverlayTop(5, 100, -150, 600, 72), 110);
  assert.equal(getDragOverlayTop(1, 0, -500, 600, 72), 0);
  assert.equal(getDragOverlayTop(5, 0, 900, 600, 72), 528);
  assert.equal(getDragOverlayTop(0, 0, 40, 50, 72), 0);
});
