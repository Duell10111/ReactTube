import assert from "node:assert/strict";
import test from "node:test";

import {
  findActiveLyricIndex,
  findLyricsBrowseId,
  isLyricsUnavailableError,
  parseMusicLyrics,
  parseTimedLyricsPage,
} from "../src/utils/music/Lyrics.ts";

function text(value) {
  return {toString: () => value};
}

/** Mirrors the nesting of a real ANDROID_MUSIC lyrics browse response. */
function lyricsPage(lyricsData) {
  return {
    contents: {
      elementRenderer: {
        newElement: {
          type: {
            componentType: {model: {timedLyricsModel: {lyricsData}}},
          },
        },
      },
    },
  };
}

function cue(line, start, end) {
  return {
    lyricLine: line,
    cueRange: {
      startTimeMilliseconds: String(start),
      endTimeMilliseconds: String(end),
      metadata: {id: "0"},
    },
  };
}

test("splits plain lyrics into lines and keeps the source attribution", () => {
  const lyrics = parseMusicLyrics({
    description: text("Line one\r\nLine two  \n\n\n\nLine three\n"),
    footer: text(" Source: Musixmatch "),
  });

  assert.deepEqual(lyrics, {
    lines: [
      {text: "Line one"},
      {text: "Line two"},
      {text: ""},
      {text: "Line three"},
    ],
    synced: false,
    source: "Source: Musixmatch",
  });
});

test("treats a missing or blank shelf as no lyrics", () => {
  assert.equal(parseMusicLyrics(undefined), undefined);
  assert.equal(parseMusicLyrics({description: text("  \n ")}), undefined);
  assert.equal(
    parseMusicLyrics({description: text("Only line"), footer: text("")})
      ?.source,
    undefined,
  );
});

test("parses synced lyrics with millisecond cue ranges", () => {
  const lyrics = parseTimedLyricsPage(
    lyricsPage({
      timedLyricsData: [
        cue("♪", 0, 6580),
        cue("I don't want a lot for Christmas", 6580, 12670),
      ],
      sourceMessage: "Source: Musixmatch",
      staticLayout: undefined,
    }),
  );

  assert.deepEqual(lyrics, {
    lines: [
      {text: "♪", startMs: 0, endMs: 6580},
      {text: "I don't want a lot for Christmas", startMs: 6580, endMs: 12670},
    ],
    synced: true,
    source: "Source: Musixmatch",
  });
});

test("keeps lines without timing as plain lyrics", () => {
  const lyrics = parseTimedLyricsPage(
    lyricsPage({
      timedLyricsData: [{lyricLine: "First"}, cue("Second", 1000, 2000)],
      staticLayout: true,
    }),
  );

  assert.deepEqual(lyrics, {
    lines: [{text: "First"}, {text: "Second"}],
    synced: false,
    source: undefined,
  });
});

test("returns undefined when the page holds no lyrics", () => {
  assert.equal(parseTimedLyricsPage({contents: {}}), undefined);
  assert.equal(
    parseTimedLyricsPage(lyricsPage({timedLyricsData: [{lyricLine: " "}]})),
    undefined,
  );
});

test("finds the lyrics tab among the watch page tabs", () => {
  const tab = (browseId, pageType) => ({
    tabRenderer: {
      endpoint: {
        browseEndpoint: {
          browseId,
          browseEndpointContextSupportedConfigs: {
            browseEndpointContextMusicConfig: {pageType},
          },
        },
      },
    },
  });
  const next = {
    contents: {
      tabs: [
        tab("MPTRt_related", "MUSIC_PAGE_TYPE_TRACK_RELATED"),
        tab("MPLYt_lyrics", "MUSIC_PAGE_TYPE_TRACK_LYRICS"),
      ],
    },
  };

  assert.equal(findLyricsBrowseId(next), "MPLYt_lyrics");
  assert.equal(findLyricsBrowseId({contents: {tabs: []}}), undefined);
});

test("picks the line being sung and holds it through pauses", () => {
  const starts = [0, 6580, 12670, 20000];

  assert.equal(findActiveLyricIndex([], 5000), -1);
  assert.equal(findActiveLyricIndex([975, 8986], 500), -1);
  assert.equal(findActiveLyricIndex(starts, 0), 0);
  assert.equal(findActiveLyricIndex(starts, 6579), 0);
  assert.equal(findActiveLyricIndex(starts, 6580), 1);
  assert.equal(findActiveLyricIndex(starts, 19999), 2);
  assert.equal(findActiveLyricIndex(starts, 999999), 3);
});

test("recognises youtubei.js 'no lyrics' errors as unavailable", () => {
  const message = Object.assign(new Error("Lyrics not available"), {
    info: "video-1",
  });
  const noTab = new Error("Could not find target tab.");

  assert.equal(isLyricsUnavailableError(message, "video-1"), true);
  assert.equal(isLyricsUnavailableError(noTab, "video-1"), true);
});

test("keeps network and other failures as errors", () => {
  assert.equal(
    isLyricsUnavailableError(new TypeError("Network request failed"), "v"),
    false,
  );
  assert.equal(
    isLyricsUnavailableError(
      Object.assign(new Error("Lyrics not available"), {info: "other"}),
      "v",
    ),
    false,
  );
  assert.equal(isLyricsUnavailableError("boom", "v"), false);
});
