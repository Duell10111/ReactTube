import assert from "node:assert/strict";
import test from "node:test";

import {
  diffPlaylistSync,
  entryFromMatch,
  isEmptySyncDiff,
  nextSyncBase,
  videosToAppend,
} from "../src/musicImport/diffPlaylistSync.ts";
import {
  entryId,
  keyTracks,
  sourceHash,
  sourceKeyOf,
} from "../src/musicImport/sourceKey.ts";

const track = (id, extra = {}) => ({
  title: `Song ${id}`,
  artists: ["Artist"],
  sourceUri: `spotify:track:${id}`,
  ...extra,
});

/** A base snapshot where every track was matched to video `v<id>`. */
function baseOf(tracks, overrides = {}) {
  return keyTracks(tracks).map(keyed => ({
    position: keyed.position,
    sourceKey: keyed.sourceKey,
    occurrence: keyed.occurrence,
    title: keyed.track.title,
    artists: keyed.track.artists,
    videoId: `v${keyed.track.sourceUri.split(":").pop()}`,
    status: "matched",
    ...(overrides[keyed.sourceKey] ?? {}),
  }));
}

const keys = entries => entries.map(entry => entry.sourceKey);

test("builds source keys from URI, then ISRC, then normalized text", () => {
  assert.equal(sourceKeyOf(track("1")), "spotify:track:1");
  assert.equal(
    sourceKeyOf({title: "Song", artists: ["A"], isrc: "gbum71029604"}),
    "isrc:GBUM71029604",
  );
  assert.equal(
    sourceKeyOf({title: "Café (Remastered)", artists: ["Björk", "X"]}),
    "norm:bjork|cafe",
  );
});

test("numbers duplicates so they stay distinct", () => {
  const keyed = keyTracks([track("1"), track("2"), track("1")]);
  assert.deepEqual(
    keyed.map(entry => [entry.sourceKey, entry.occurrence, entry.position]),
    [
      ["spotify:track:1", 0, 0],
      ["spotify:track:2", 0, 1],
      ["spotify:track:1", 1, 2],
    ],
  );
  assert.equal(entryId(keyed[2]), "spotify:track:1#1");
});

test("hashes the ordered source", () => {
  const a = keyTracks([track("1"), track("2")]);
  const b = keyTracks([track("2"), track("1")]);
  assert.equal(sourceHash(a), sourceHash(keyTracks([track("1"), track("2")])));
  assert.notEqual(sourceHash(a), sourceHash(b));
  assert.notEqual(sourceHash(a), sourceHash(keyTracks([track("1")])));
});

test("reports nothing when source and target are unchanged", () => {
  const tracks = [track("1"), track("2")];
  const diff = diffPlaylistSync({
    base: baseOf(tracks),
    source: keyTracks(tracks),
    targetVideoIds: ["v1", "v2"],
    mode: "mirror",
  });
  assert.equal(isEmptySyncDiff(diff), true);
  assert.deepEqual(keys(diff.unchanged), [
    "spotify:track:1",
    "spotify:track:2",
  ]);
});

test("returns new source entries for matching", () => {
  const diff = diffPlaylistSync({
    base: baseOf([track("1")]),
    source: keyTracks([track("0"), track("1"), track("2")]),
    targetVideoIds: ["v1"],
    mode: "addOnly",
  });
  assert.deepEqual(
    diff.toAdd.map(keyed => keyed.sourceKey),
    ["spotify:track:0", "spotify:track:2"],
  );
  assert.equal(diff.unchanged[0].position, 1, "positions follow the source");
});

test("only reports removals in add-only mode", () => {
  const diff = diffPlaylistSync({
    base: baseOf([track("1"), track("2")]),
    source: keyTracks([track("1")]),
    targetVideoIds: ["v1", "v2"],
    mode: "addOnly",
  });
  assert.deepEqual(keys(diff.removedFromSource), ["spotify:track:2"]);
  assert.deepEqual(diff.toRemove, []);
});

test("removes videos in mirror mode only when still present and unused", () => {
  const tracks = [track("1"), track("2"), track("3"), track("4")];
  const base = baseOf(tracks, {
    // Two source tracks matched to the same video.
    "spotify:track:3": {videoId: "v1"},
    // The user excluded this one during review.
    "spotify:track:4": {status: "excluded", videoId: undefined},
  });
  const diff = diffPlaylistSync({
    base,
    source: keyTracks([track("1")]),
    // v2 is gone already; "mine" was added by the user.
    targetVideoIds: ["v1", "mine"],
    mode: "mirror",
  });
  assert.deepEqual(diff.toRemove, []);
  assert.deepEqual(keys(diff.keptShared), ["spotify:track:3"]);
  assert.deepEqual(keys(diff.removedFromSource), [
    "spotify:track:2",
    "spotify:track:3",
    "spotify:track:4",
  ]);

  const removeAll = diffPlaylistSync({
    base,
    source: [],
    targetVideoIds: ["v1", "v2", "mine"],
    mode: "mirror",
  });
  assert.deepEqual(
    removeAll.toRemove.map(removal => [removal.videoId, keys(removal.entries)]),
    [
      ["v1", ["spotify:track:1", "spotify:track:3"]],
      ["v2", ["spotify:track:2"]],
    ],
    "user-added videos are never removed",
  );
});

test("treats a video the user deleted from the target as skipped", () => {
  const tracks = [track("1"), track("2")];
  const diff = diffPlaylistSync({
    base: baseOf(tracks),
    source: keyTracks(tracks),
    targetVideoIds: ["v1"],
    mode: "addOnly",
  });
  assert.deepEqual(keys(diff.skippedByUser), ["spotify:track:2"]);
  assert.deepEqual(diff.toAdd, []);

  const next = nextSyncBase(diff, []);
  assert.deepEqual(
    next.map(entry => [entry.sourceKey, entry.status, entry.videoId]),
    [
      ["spotify:track:1", "matched", "v1"],
      ["spotify:track:2", "excluded", undefined],
    ],
  );
  // The user can take the decision back during review.
  const restored = nextSyncBase(diff, [], new Set(["spotify:track:2#0"]));
  assert.equal(restored[1].status, "matched");
});

test("keeps user decisions of earlier runs", () => {
  const tracks = [track("1"), track("2")];
  const diff = diffPlaylistSync({
    base: baseOf(tracks, {
      "spotify:track:1": {status: "excluded", videoId: undefined},
      "spotify:track:2": {status: "unmatched", videoId: undefined},
    }),
    source: keyTracks(tracks),
    targetVideoIds: [],
    mode: "mirror",
  });
  assert.deepEqual(
    diff.toAdd,
    [],
    "excluded and unmatched are not asked again",
  );
  assert.deepEqual(diff.skippedByUser, []);
  assert.deepEqual(keys(diff.unchanged), [
    "spotify:track:1",
    "spotify:track:2",
  ]);
});

test("handles duplicates by occurrence", () => {
  const diff = diffPlaylistSync({
    base: baseOf([track("1"), track("1")]),
    source: keyTracks([track("1")]),
    targetVideoIds: ["v1"],
    mode: "mirror",
  });
  // The second copy is gone, but the first one still uses the video.
  assert.deepEqual(diff.removedFromSource.map(entryId), ["spotify:track:1#1"]);
  assert.deepEqual(diff.toRemove, []);
  assert.deepEqual(diff.keptShared.map(entryId), ["spotify:track:1#1"]);

  const added = diffPlaylistSync({
    base: baseOf([track("1")]),
    source: keyTracks([track("1"), track("1")]),
    targetVideoIds: ["v1"],
    mode: "addOnly",
  });
  assert.deepEqual(added.toAdd.map(entryId), ["spotify:track:1#1"]);
});

test("derives no removals from a capped source", () => {
  const base = baseOf(Array.from({length: 100}, (_, i) => track(String(i))));
  // Two tracks were inserted at the top; the last two moved past the cap.
  const source = keyTracks([
    track("new1"),
    track("new2"),
    ...Array.from({length: 98}, (_, i) => track(String(i))),
  ]);
  const diff = diffPlaylistSync({
    base,
    source,
    targetVideoIds: base.map(entry => entry.videoId),
    mode: "mirror",
    sourceTruncated: true,
  });
  assert.deepEqual(diff.toRemove, []);
  assert.deepEqual(diff.removedFromSource, []);
  assert.deepEqual(keys(diff.unseen), ["spotify:track:98", "spotify:track:99"]);

  const matches = diff.toAdd.map(keyed => ({
    keyed,
    match: {
      track: keyed.track,
      confidence: "high",
      selected: {
        videoId: `v-${keyed.sourceKey}`,
        title: "",
        artists: [],
        type: "song",
      },
      alternatives: [],
      excluded: false,
    },
  }));
  const next = nextSyncBase(diff, matches);
  assert.equal(next.length, 102);
  assert.deepEqual(
    next.slice(0, 2).map(entry => [entry.sourceKey, entry.position]),
    [
      ["spotify:track:new1", 0],
      ["spotify:track:new2", 1],
    ],
  );
  assert.deepEqual(
    next.slice(100).map(entry => [entry.sourceKey, entry.position]),
    [
      ["spotify:track:98", 100],
      ["spotify:track:99", 101],
    ],
  );
});

test("stores reviewed matches with the user's decision", () => {
  const [keyed] = keyTracks([track("1")]);
  const selected = {videoId: "v1", title: "", artists: [], type: "song"};
  const base = {
    track: keyed.track,
    confidence: "low",
    alternatives: [],
    excluded: false,
  };
  assert.equal(entryFromMatch(keyed, {...base, selected}).status, "matched");
  assert.equal(
    entryFromMatch(keyed, {...base, selected, manual: true}).status,
    "manual",
  );
  assert.equal(
    entryFromMatch(keyed, {...base, selected, excluded: true}).status,
    "excluded",
  );
  assert.equal(
    entryFromMatch(keyed, {...base, selected, excluded: true}).videoId,
    undefined,
  );
  assert.equal(entryFromMatch(keyed, base).status, "unmatched");
});

test("does not add a video twice when a partly applied sync is retried", () => {
  const selected = videoId => ({
    selected: {videoId, title: "", artists: [], type: "song"},
    excluded: false,
  });
  const matches = [
    selected("a"),
    selected("b"),
    selected("a"),
    {excluded: false},
  ];
  assert.deepEqual(videosToAppend(matches), ["a", "b"]);
  // "a" was appended before the first attempt failed.
  assert.deepEqual(videosToAppend(matches, ["x", "a"]), ["b"]);
});
