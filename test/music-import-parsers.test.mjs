import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {dirname, join} from "node:path";
import test from "node:test";
import {fileURLToPath} from "node:url";

import {
  CsvImportError,
  detectDelimiter,
  looksLikeCsv,
  parseCsvPlaylist,
  parseCsvRows,
  parseDuration,
} from "../src/musicImport/sources/csv.ts";
import {
  looksLikePlaylistLink,
  parseSourceInput,
} from "../src/musicImport/sources/parseSourceInput.ts";
import {
  parsePlainTextPlaylist,
  parseTrackLine,
} from "../src/musicImport/sources/plainText.ts";
import {readTextSource} from "../src/musicImport/sources/readText.ts";
import {
  parseSpotifyEmbed,
  SpotifyEmbedError,
  spotifyEmbedUrl,
  splitSpotifyArtists,
} from "../src/musicImport/sources/spotifyEmbed.ts";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
/** Swaps ' for ", keeping Prettier and the ESLint quote rule apart. */
const dq = text => text.replaceAll("'", String.fromCharCode(34));
const BOM = String.fromCharCode(0xfeff);
const fixture = name => readFileSync(join(FIXTURES, name), "utf8");

test("recognises Spotify playlist links in their variants", () => {
  const id = "37i9dQZF1DXcBWIGoYBM5M";
  for (const input of [
    `https://open.spotify.com/playlist/${id}`,
    `https://open.spotify.com/playlist/${id}?si=abc123&pt=x`,
    `https://open.spotify.com/intl-de/playlist/${id}?si=abc`,
    `https://open.spotify.com/embed/playlist/${id}`,
    `spotify:playlist:${id}`,
    `spotify:user:someone:playlist:${id}`,
    `  https://open.spotify.com/playlist/${id}\n`,
    `Hör dir das an: https://open.spotify.com/playlist/${id}?si=1`,
  ]) {
    assert.deepEqual(
      parseSourceInput(input),
      {kind: "spotify", playlistId: id},
      input,
    );
  }
});

test("recognises Amazon Music playlist links", () => {
  assert.deepEqual(
    parseSourceInput("https://music.amazon.de/playlists/B07ABCDEF1"),
    {kind: "amazon", playlistId: "B07ABCDEF1"},
  );
  assert.deepEqual(
    parseSourceInput(
      "https://music.amazon.com/user-playlists/a1b2c3d4e5f6?ref=dm_sh_x",
    ),
    {kind: "amazon", playlistId: "a1b2c3d4e5f6"},
  );
});

test("treats track lists and other links as text", () => {
  assert.equal(parseSourceInput("a-ha - Take On Me").kind, "text");
  assert.equal(
    parseSourceInput("https://open.spotify.com/album/1A2GTWGtFfWp7KSQTwWOyo")
      .kind,
    "text",
  );
  // A long list that happens to contain a link stays a list.
  const list = [
    "Queen - Bohemian Rhapsody",
    "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M",
    "a-ha - Take On Me",
    "Oasis - Wonderwall",
  ].join("\n");
  assert.equal(parseSourceInput(list).kind, "text");
  assert.equal(looksLikePlaylistLink("hello"), false);
});

test("reads the playlist from the Spotify embed data", () => {
  const playlist = parseSpotifyEmbed(
    fixture("spotify-embed-playlist.html"),
    "37i9dQZF1DXcBWIGoYBM5M",
  );
  assert.equal(playlist.name, "Today’s Top Hits");
  assert.equal(playlist.source, "spotify");
  assert.equal(playlist.sourceRef, "37i9dQZF1DXcBWIGoYBM5M");
  assert.equal(playlist.truncated, false);
  assert.equal(playlist.tracks.length, 3);
  assert.deepEqual(playlist.tracks[1], {
    title: "BbY WOW",
    artists: ["KAROL G", "Judeline", "rusowsky"],
    durationMs: 225834,
    explicit: false,
    sourceUri: "spotify:track:3h5T5JypYU7huFiVYhv1dr",
  });
  assert.equal(playlist.tracks[2].explicit, true);
});

test("marks a Spotify embed with 100 tracks as truncated", () => {
  const trackList = Array.from({length: 100}, (_, i) => ({
    uri: `spotify:track:${i}`,
    title: `Song ${i}`,
    subtitle: "Artist",
    duration: 200000,
    entityType: "track",
  }));
  const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
    {props: {pageProps: {state: {data: {entity: {name: "Big", trackList}}}}}},
  )}</script>`;
  const playlist = parseSpotifyEmbed(html, "x");
  assert.equal(playlist.truncated, true);
  assert.equal(playlist.tracks.length, 100);
});

test("skips podcast episodes in a Spotify playlist", () => {
  const html = `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(
    {
      props: {
        pageProps: {
          state: {
            data: {
              entity: {
                name: "Mixed",
                trackList: [
                  {title: "Episode", subtitle: "Show", entityType: "episode"},
                  {title: "Song", subtitle: "Artist", entityType: "track"},
                ],
              },
            },
          },
        },
      },
    },
  )}</script>`;
  assert.deepEqual(
    parseSpotifyEmbed(html, "x").tracks.map(track => track.title),
    ["Song"],
  );
});

test("reports missing, private and changed Spotify pages distinctly", () => {
  const page = pageProps =>
    `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify({
      props: {pageProps},
    })}</script>`;
  const codeOf = html => {
    try {
      parseSpotifyEmbed(html, "x");
    } catch (error) {
      assert.ok(error instanceof SpotifyEmbedError);
      return error.code;
    }
    return "no error";
  };
  assert.equal(
    codeOf(page({status: 404, title: "Page not found"})),
    "notFound",
  );
  assert.equal(codeOf(page({state: {data: {}}})), "unavailable");
  assert.equal(codeOf(page({})), "format");
  assert.equal(codeOf("<html>no data</html>"), "format");
  assert.equal(
    codeOf(dq("<script id='__NEXT_DATA__' type='application/json'>{</script>")),
    "format",
  );
});

test("builds the embed URL and splits artists on non-breaking spaces", () => {
  assert.equal(
    spotifyEmbedUrl("abc"),
    "https://open.spotify.com/embed/playlist/abc",
  );
  assert.deepEqual(splitSpotifyArtists("Dave,\u00a0Tems"), ["Dave", "Tems"]);
});

test("parses CSV quoting, escaped quotes, CRLF and a BOM", () => {
  assert.deepEqual(
    parseCsvRows(BOM + dq("a,b\r\n'x, y','say ''hi'''\r\n\r\nz,\n"), ","),
    [
      ["a", "b"],
      ["x, y", dq("say 'hi'")],
      ["z", ""],
    ],
  );
  assert.equal(detectDelimiter("title;artist;album\n"), ";");
  assert.equal(detectDelimiter(dq("'a,b';c;d\n")), ";");
  assert.equal(detectDelimiter("a\tb\n"), "\t");
});

test("reads an Exportify export", () => {
  const playlist = parseCsvPlaylist(
    fixture("music-import/exportify.csv"),
    "exportify",
  );
  assert.equal(playlist.name, "exportify");
  assert.equal(playlist.source, "csv");
  assert.equal(playlist.tracks.length, 3);
  assert.deepEqual(playlist.tracks[0], {
    title: "Take on Me",
    artists: ["a-ha"],
    album: "Hunting High and Low",
    durationMs: 225280,
    isrc: undefined,
    explicit: false,
    sourceUri: "spotify:track:2WfaOiMkCvy7F5fcp2zZ8L",
  });
  assert.deepEqual(playlist.tracks[2].artists, [
    "Justice",
    "Tame Impala",
    "SZA",
  ]);
});

test("reads a TuneMyMusic export with BOM, CRLF and a playlist column", () => {
  const playlist = parseCsvPlaylist(
    fixture("music-import/tunemymusic.csv"),
    "file",
  );
  assert.equal(playlist.name, "Road Trip");
  assert.deepEqual(
    playlist.tracks.map(track => [track.title, track.artists, track.isrc]),
    [
      ["Bohemian Rhapsody - Remastered 2011", ["Queen"], "GBUM71029604"],
      ["Hello, Goodbye", ["The Beatles"], "GBAYE0601642"],
      ["Blinding Lights", ["The Weeknd"], "USUG11904206"],
    ],
  );
});

test("reads a semicolon separated Soundiiz export", () => {
  const playlist = parseCsvPlaylist(
    fixture("music-import/soundiiz.csv"),
    "file",
  );
  assert.deepEqual(
    playlist.tracks.map(track => [track.title, track.artists[0], track.isrc]),
    [
      ["Wonderwall - Remastered", "Oasis", "GBBQY0700227"],
      ["Café del Mar (Energy 52 Remix)", "Energy 52", undefined],
    ],
  );
});

test("rejects CSV content without a title column", () => {
  assert.throws(
    () => parseCsvPlaylist("foo,bar\n1,2\n", "x"),
    error => error instanceof CsvImportError && error.code === "noTitleColumn",
  );
  assert.throws(
    () => parseCsvPlaylist("", "x"),
    error => error instanceof CsvImportError && error.code === "empty",
  );
});

test("parses durations in several notations", () => {
  assert.equal(parseDuration("3:45"), 225000);
  assert.equal(parseDuration("1:02:03"), 3723000);
  assert.equal(parseDuration("225000", "Duration (ms)"), 225000);
  assert.equal(parseDuration("225", "Duration"), 225000);
  assert.equal(parseDuration("225000", "Duration"), 225000);
  assert.equal(parseDuration(""), undefined);
  assert.equal(parseDuration("n/a"), undefined);
});

test("reads track lines in the supported text formats", () => {
  assert.deepEqual(parseTrackLine("a-ha - Take On Me"), {
    title: "Take On Me",
    artists: ["a-ha"],
    orderUncertain: true,
  });
  assert.deepEqual(parseTrackLine("Take On Me – a-ha"), {
    title: "Take On Me",
    artists: ["a-ha"],
    orderUncertain: true,
  });
  assert.deepEqual(parseTrackLine("Wonderwall by Oasis"), {
    title: "Wonderwall",
    artists: ["Oasis"],
  });
  assert.deepEqual(parseTrackLine("12. Queen - Bohemian Rhapsody"), {
    title: "Bohemian Rhapsody",
    artists: ["Queen"],
    orderUncertain: true,
  });
  assert.deepEqual(parseTrackLine("#3 Yesterday"), {
    title: "Yesterday",
    artists: [],
  });
  assert.equal(parseTrackLine("   "), undefined);
});

test("reads pasted text as CSV only when it has a known header", () => {
  const list = parsePlainTextPlaylist(
    "Queen - Bohemian Rhapsody\n\nOasis - Wonderwall\n",
    "Mine",
  );
  assert.equal(list.tracks.length, 2);
  assert.equal(list.name, "Mine");

  assert.equal(looksLikeCsv("Track Name,Artist Name(s)\nA,B\n"), true);
  assert.equal(looksLikeCsv("Queen - Bohemian Rhapsody\n"), false);
  assert.equal(
    readTextSource("Track Name,Artist Name(s)\nA,B\n", "x").source,
    "csv",
  );
  assert.equal(readTextSource("Queen - Bohemian Rhapsody", "x").source, "text");
});
