import assert from "node:assert/strict";
import test from "node:test";

import {
  chunk,
  importTargets,
  saveToYouTube,
  selectedCandidates,
  toLocalTracks,
  YOUTUBE_PLAYLIST_LIMIT,
} from "../src/musicImport/saveImportedPlaylist.ts";

const ids = count => Array.from({length: count}, (_, i) => `v${i}`);

function recordingWriter({failOn} = {}) {
  const calls = [];
  let addCount = 0;
  return {
    calls,
    writer: {
      create: async (name, videoIds) => {
        calls.push(["create", name, videoIds.length]);
        return "PL1";
      },
      add: async (playlistId, videoIds) => {
        addCount++;
        if (failOn === addCount) {
          throw new Error("HTTP 500");
        }
        calls.push(["add", playlistId, videoIds[0], videoIds.length]);
      },
    },
  };
}

test("splits into chunks", () => {
  assert.deepEqual(chunk([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(chunk([], 3), []);
  assert.throws(() => chunk([1], 0));
});

test("creates with the first chunk and appends the rest", async () => {
  const {calls, writer} = recordingWriter();
  const progress = [];
  const result = await saveToYouTube("Mix", ids(120), writer, {
    chunkSize: 50,
    onProgress: p => progress.push(p.saved),
  });
  assert.deepEqual(calls, [
    ["create", "Mix", 50],
    ["add", "PL1", "v50", 50],
    ["add", "PL1", "v100", 20],
  ]);
  assert.deepEqual(result, {playlistId: "PL1", saved: 120, total: 120});
  assert.deepEqual(progress, [50, 100, 120]);
});

test("keeps the playlist after a failed chunk and resumes without duplicates", async () => {
  const first = recordingWriter({failOn: 2});
  const partial = await saveToYouTube("Mix", ids(160), first.writer, {
    chunkSize: 50,
  });
  assert.equal(partial.playlistId, "PL1");
  assert.equal(partial.saved, 100);
  assert.equal(partial.error.message, "HTTP 500");

  const second = recordingWriter();
  const done = await saveToYouTube("Mix", ids(160), second.writer, {
    chunkSize: 50,
    resume: partial,
  });
  assert.deepEqual(second.calls, [
    ["add", "PL1", "v100", 50],
    ["add", "PL1", "v150", 10],
  ]);
  assert.equal(done.saved, 160);
  assert.equal(done.error, undefined);
});

test("reports a failed creation without a playlist id", async () => {
  const result = await saveToYouTube("Mix", ids(3), {
    create: async () => {
      throw new Error("not signed in");
    },
    add: async () => {},
  });
  assert.equal(result.playlistId, undefined);
  assert.equal(result.saved, 0);
  assert.ok(result.error);
});

test("stops at YouTube's playlist limit", async () => {
  const {writer} = recordingWriter();
  const result = await saveToYouTube(
    "Big",
    ids(YOUTUBE_PLAYLIST_LIMIT + 10),
    writer,
    {
      chunkSize: 1000,
    },
  );
  assert.equal(result.total, YOUTUBE_PLAYLIST_LIMIT);
  assert.equal(result.saved, YOUTUBE_PLAYLIST_LIMIT);
});

test("saves selected, not excluded tracks once each", () => {
  const candidate = (videoId, extra = {}) => ({
    videoId,
    title: `T ${videoId}`,
    artists: ["A", "B"],
    type: "song",
    ...extra,
  });
  const matches = [
    {selected: candidate("a"), excluded: false},
    {selected: candidate("b"), excluded: true},
    {selected: undefined, excluded: false},
    {selected: candidate("a"), excluded: false},
    {
      selected: candidate("c", {
        durationMs: 61500,
        thumbnailUrl: "https://i/c",
      }),
      excluded: false,
    },
  ];
  const selected = selectedCandidates(matches);
  assert.deepEqual(
    selected.map(item => item.videoId),
    ["a", "c"],
  );
  assert.deepEqual(toLocalTracks(selected)[1], {
    videoId: "c",
    title: "T c",
    author: "A, B",
    durationSeconds: 62,
    coverUrl: "https://i/c",
  });
});

test("offers YouTube Music only with a session and defaults to it", () => {
  assert.deepEqual(importTargets(true), {
    kind: "youtube",
    available: ["youtube", "local"],
  });
  assert.deepEqual(importTargets(false), {kind: "local", available: ["local"]});
});
