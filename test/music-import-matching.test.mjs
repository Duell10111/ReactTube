import assert from "node:assert/strict";
import test from "node:test";

import {
  classify,
  evaluateCandidates,
  matchCacheKey,
  MatchAbortedError,
  matchTracks,
  scoreCandidate,
  searchQueryFor,
  summarizeMatches,
} from "../src/musicImport/matchTracks.ts";
import {
  artistSimilarity,
  normalizeForMatch,
  titleSimilarity,
  unrequestedVersions,
  versionTagsOf,
} from "../src/utils/music/trackMatching.ts";

const track = (title, artists = [], extra = {}) => ({title, artists, ...extra});
const song = (videoId, title, artists, extra = {}) => ({
  videoId,
  title,
  artists,
  type: "song",
  ...extra,
});

test("normalizes features, remasters and accents away", () => {
  assert.equal(
    normalizeForMatch("Bohemian Rhapsody - Remastered 2011"),
    "bohemian rhapsody",
  );
  assert.equal(normalizeForMatch("Raindance (feat. Tems)"), "raindance");
  assert.equal(normalizeForMatch("Schrei nach Liebe"), "schrei nach liebe");
  assert.equal(normalizeForMatch("Café"), "cafe");
});

test("detects version tags only as whole words", () => {
  assert.deepEqual(versionTagsOf("Hotel California - Live on MTV"), ["live"]);
  assert.deepEqual(versionTagsOf("Song (Acoustic Version)"), ["acoustic"]);
  assert.deepEqual(versionTagsOf("Deliver"), []);
  assert.deepEqual(unrequestedVersions("Song", "Song (Live)"), ["live"]);
  assert.deepEqual(unrequestedVersions("Song - Live", "Song (Live)"), []);
});

test("rates titles and artists by similarity", () => {
  assert.equal(titleSimilarity("Take On Me", "Take on Me"), 1);
  assert.equal(titleSimilarity("Song", "Song (Remastered 2009)"), 1);
  assert.ok(titleSimilarity("Hello", "Goodbye") < 0.5);
  // A long title sharing only a prefix is not close.
  assert.ok(titleSimilarity("Nobody Artist XYZ", "NoBody") < 0.6);
  assert.equal(artistSimilarity(["The Beatles"], ["Beatles"]), 0.9);
  assert.equal(artistSimilarity(["Dave", "Tems"], ["Tems"]), 1);
  assert.equal(artistSimilarity(["Queen"], ["ABBA"]), 0);
});

test("prefers the original artist over a cover with the same title", () => {
  const source = track("Hurt", ["Johnny Cash"], {durationMs: 218000});
  const match = evaluateCandidates(source, [
    song("cover", "Hurt", ["Nine Inch Nails"], {durationMs: 373000}),
    song("cash", "Hurt", ["Johnny Cash"], {durationMs: 218000}),
  ]);
  assert.equal(match.selected.videoId, "cash");
  assert.equal(match.confidence, "high");
  assert.deepEqual(
    match.alternatives.map(alternative => alternative.videoId),
    ["cover"],
  );
});

test("avoids live and karaoke versions the source does not ask for", () => {
  const source = track("Eye of the Tiger", ["Survivor"]);
  const match = evaluateCandidates(source, [
    song("karaoke", "Eye of the Tiger (Karaoke Version)", ["Karaoke Hits"]),
    song("live", "Eye of the Tiger (Live)", ["Survivor"]),
    song("studio", "Eye of the Tiger", ["Survivor"]),
  ]);
  assert.equal(match.selected.videoId, "studio");

  const live = evaluateCandidates(
    track("Eye of the Tiger - Live", ["Survivor"]),
    [
      song("studio", "Eye of the Tiger", ["Survivor"]),
      song("live", "Eye of the Tiger (Live)", ["Survivor"]),
    ],
  );
  assert.equal(live.selected.videoId, "live");
});

test("penalizes a large duration difference", () => {
  const source = track("Song", ["Artist"], {durationMs: 200000});
  const close = scoreCandidate(
    source,
    song("a", "Song", ["Artist"], {durationMs: 201000}),
  );
  const far = scoreCandidate(
    source,
    song("b", "Song", ["Artist"], {durationMs: 260000}),
  );
  assert.ok(close.score - far.score >= 50);
  // Far off in length is never a confident match.
  assert.notEqual(
    evaluateCandidates(source, [
      song("b", "Song", ["Artist"], {durationMs: 260000}),
    ]).confidence,
    "high",
  );
});

test("reads music video titles of the form 'Artist - Title'", () => {
  const source = track("Take On Me", ["a-ha"]);
  const match = evaluateCandidates(source, [
    {
      videoId: "mv",
      title: "a-ha - Take On Me (Official Video)",
      artists: ["Rhino"],
      type: "video",
    },
  ]);
  assert.equal(match.selected.videoId, "mv");
  assert.equal(match.confidence, "high");
});

test("tries both orders when pasted text does not say which part is the artist", () => {
  const swapped = track("Hallelujah", ["Jeff Buckley"]);
  const reversed = track("Jeff Buckley", ["Hallelujah"], {
    orderUncertain: true,
  });
  const candidate = song("x", "Hallelujah", ["Jeff Buckley"]);
  assert.equal(
    scoreCandidate(reversed, candidate).score,
    scoreCandidate(swapped, candidate).score,
  );
  assert.ok(
    scoreCandidate(track("Jeff Buckley", ["Hallelujah"]), candidate).score <
      scoreCandidate(reversed, candidate).score,
  );
});

test("classifies without artist at most as uncertain and unrelated results as not found", () => {
  const bare = evaluateCandidates(track("Take On Me"), [
    song("x", "Take on Me", ["a-ha"]),
  ]);
  assert.equal(bare.confidence, "low");
  assert.equal(bare.selected.videoId, "x");

  const unrelated = evaluateCandidates(
    track("Nobody Artist XYZ", ["Some Totally Unknown Song"], {
      orderUncertain: true,
    }),
    [song("y", "NoBody", ["Only Art Entertainment"])],
  );
  assert.equal(unrelated.confidence, "none");
  assert.equal(unrelated.selected, undefined);
  assert.deepEqual(
    unrelated.alternatives.map(alternative => alternative.videoId),
    ["y"],
  );
  assert.equal(classify(track("x", ["y"]), undefined), "none");
  assert.equal(evaluateCandidates(track("x", ["y"]), []).confidence, "none");
});

test("builds the search text without features and remaster notes", () => {
  assert.equal(
    searchQueryFor(track("Raindance (feat. Tems)", ["Dave", "Tems"])),
    "Raindance Dave",
  );
  assert.equal(
    searchQueryFor(track("Hey Jude - Remastered 2015", ["The Beatles"])),
    "Hey Jude The Beatles",
  );
  assert.equal(
    searchQueryFor(track("Hotel California - Live on MTV", ["Eagles"])),
    "Hotel California - Live on MTV Eagles",
  );
  assert.equal(
    searchQueryFor(track("Song (Acoustic)", ["A"])),
    "Song (Acoustic) A",
  );
  assert.equal(
    searchQueryFor(track("Dancing with Myself", ["Billy Idol"])),
    "Dancing with Myself Billy Idol",
  );
});

function fakeSearch(results, log = []) {
  return async (query, type) => {
    log.push(`${type}:${query}`);
    const value = results[`${type}:${query}`];
    if (value instanceof Error) {
      throw value;
    }
    return value ?? [];
  };
}

const noSleep = async () => {};

test("searches songs first and falls back to videos", async () => {
  const log = [];
  const search = fakeSearch(
    {
      "song:Hurt Johnny Cash": [song("cash", "Hurt", ["Johnny Cash"])],
      "song:Rare B-Side Someone": [],
      "video:Rare B-Side Someone": [
        {
          videoId: "v",
          title: "Rare B-Side",
          artists: ["Someone"],
          type: "video",
        },
      ],
    },
    log,
  );
  const matches = await matchTracks(
    [track("Hurt", ["Johnny Cash"]), track("Rare B-Side", ["Someone"])],
    {search, concurrency: 1, sleep: noSleep},
  );
  assert.equal(matches[0].selected.videoId, "cash");
  assert.equal(matches[1].selected.videoId, "v");
  // A confident song result needs no video search.
  assert.deepEqual(log, [
    "song:Hurt Johnny Cash",
    "song:Rare B-Side Someone",
    "video:Rare B-Side Someone",
  ]);
});

test("searches duplicates only once", async () => {
  const log = [];
  const search = fakeSearch(
    {"song:Hurt Johnny Cash": [song("cash", "Hurt", ["Johnny Cash"])]},
    log,
  );
  const tracks = [
    track("Hurt", ["Johnny Cash"]),
    track("Hurt", ["Johnny Cash"]),
  ];
  assert.equal(matchCacheKey(tracks[0]), matchCacheKey(tracks[1]));
  const matches = await matchTracks(tracks, {
    search,
    concurrency: 2,
    sleep: noSleep,
  });
  assert.equal(log.length, 1);
  assert.equal(matches[1].selected.videoId, "cash");
  assert.equal(matches[1].track, tracks[1]);
});

test("marks failed searches, slows down and keeps going", async () => {
  const pauses = [];
  const search = fakeSearch({
    "song:A X": new Error("429"),
    "song:B X": [song("b", "B", ["X"])],
  });
  const progress = [];
  const matches = await matchTracks([track("A", ["X"]), track("B", ["X"])], {
    search,
    concurrency: 1,
    delayMs: 100,
    sleep: async ms => pauses.push(ms),
    onMatch: index => progress.push(index),
  });
  assert.equal(matches[0].failed, true);
  assert.equal(matches[0].confidence, "none");
  assert.equal(matches[1].selected.videoId, "b");
  assert.deepEqual(progress, [0, 1]);
  assert.ok(pauses[0] > 100, "slows down after a failure");
  assert.ok(pauses[1] < pauses[0], "speeds up again after a success");
});

test("stops requesting after repeated failures", async () => {
  const log = [];
  const search = async query => {
    log.push(query);
    throw new Error("bot check");
  };
  const tracks = Array.from({length: 10}, (_, i) => track(`T${i}`, ["X"]));
  const matches = await matchTracks(tracks, {
    search,
    concurrency: 1,
    maxConsecutiveFailures: 3,
    sleep: noSleep,
  });
  assert.equal(log.length, 3);
  assert.ok(matches.every(match => match.failed));
});

test("retries only failed tracks of an earlier run", async () => {
  const log = [];
  const search = fakeSearch({"song:B X": [song("b", "B", ["X"])]}, log);
  const previous = [
    {
      track: track("A", ["X"]),
      confidence: "high",
      selected: song("a", "A", ["X"]),
      alternatives: [],
      excluded: false,
    },
    {
      track: track("B", ["X"]),
      confidence: "none",
      alternatives: [],
      excluded: false,
      failed: true,
    },
  ];
  const matches = await matchTracks(
    previous.map(match => match.track),
    {search, existing: previous, sleep: noSleep},
  );
  assert.deepEqual(log, ["song:B X"]);
  assert.equal(matches[0], previous[0]);
  assert.equal(matches[1].selected.videoId, "b");
});

test("cancels through an abort signal", async () => {
  const controller = new globalThis.AbortController();
  const search = async () => {
    controller.abort();
    return [];
  };
  await assert.rejects(
    matchTracks([track("A", ["X"]), track("B", ["X"])], {
      search,
      concurrency: 1,
      signal: controller.signal,
      sleep: noSleep,
    }),
    MatchAbortedError,
  );
});

test("summarizes the review state", () => {
  const base = {alternatives: [], excluded: false};
  const summary = summarizeMatches([
    {
      ...base,
      track: track("a"),
      confidence: "high",
      selected: song("a", "a", []),
    },
    {
      ...base,
      track: track("b"),
      confidence: "low",
      selected: song("b", "b", []),
    },
    {
      ...base,
      track: track("c"),
      confidence: "low",
      selected: song("c", "c", []),
      manual: true,
    },
    {...base, track: track("d"), confidence: "none"},
    {...base, track: track("e"), confidence: "high", excluded: true},
    {...base, track: track("f"), confidence: "none", failed: true},
  ]);
  assert.deepEqual(summary, {
    total: 6,
    matched: 2,
    uncertain: 1,
    notFound: 1,
    excluded: 1,
    failed: 1,
  });
});

test("sorts review rows into filters and keeps their positions", async () => {
  const {filterMatches, matchCategory, candidateSubtitle, formatTrackDuration} =
    await import("../src/components/music/import/importReviewModel.ts");
  const base = {alternatives: [], excluded: false};
  const selected = song("a", "A", ["X", "Y"], {durationMs: 225000});
  const matches = [
    {...base, track: track("1"), confidence: "high", selected},
    {...base, track: track("2"), confidence: "low", selected},
    {...base, track: track("3"), confidence: "low", selected, manual: true},
    {...base, track: track("4"), confidence: "none"},
    {...base, track: track("5"), confidence: "none", failed: true},
    {...base, track: track("6"), confidence: "high", selected, excluded: true},
  ];
  assert.deepEqual(matches.map(matchCategory), [
    "matched",
    "uncertain",
    "matched",
    "notFound",
    "notFound",
    "excluded",
  ]);
  assert.deepEqual(
    filterMatches(matches, "notFound").map(row => row.index),
    [3, 4],
  );
  assert.equal(filterMatches(matches, "all").length, 6);
  assert.equal(formatTrackDuration(225000), "3:45");
  assert.equal(formatTrackDuration(61000), "1:01");
  assert.equal(formatTrackDuration(undefined), undefined);
  assert.equal(candidateSubtitle(selected), "X, Y · 3:45");
});

test("maps source errors to what the user is told", async () => {
  const {ImportError, importErrorCodeOf} = await import(
    "../src/musicImport/importErrors.ts"
  );
  const {SpotifyEmbedError} = await import(
    "../src/musicImport/sources/spotifyEmbed.ts"
  );
  const {CsvImportError} = await import("../src/musicImport/sources/csv.ts");
  assert.equal(
    importErrorCodeOf(new ImportError("amazonLink"), "loadFailed"),
    "amazonLink",
  );
  assert.equal(
    importErrorCodeOf(new SpotifyEmbedError("notFound", ""), "loadFailed"),
    "spotifyNotFound",
  );
  assert.equal(
    importErrorCodeOf(new SpotifyEmbedError("unavailable", ""), "loadFailed"),
    "spotifyUnavailable",
  );
  assert.equal(
    importErrorCodeOf(new CsvImportError("noTitleColumn", ""), "loadFailed"),
    "csvNoTitle",
  );
  const missing = new Error("gone");
  missing.name = "ImportTargetMissingError";
  assert.equal(importErrorCodeOf(missing, "syncFailed"), "targetMissing");
  assert.equal(importErrorCodeOf(new Error("x"), "syncFailed"), "syncFailed");
});
