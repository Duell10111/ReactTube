import assert from "node:assert/strict";
import test from "node:test";

import {
  isMusicVideoMatch,
  musicVideoSearchQuery,
  normalizeMusicText,
  pickMusicVideo,
  toMusicVideoCandidates,
} from "../src/utils/music/MusicVideoMatch.ts";

const OMV = "MUSIC_VIDEO_TYPE_OMV";
const UGC = "MUSIC_VIDEO_TYPE_UGC";

function video(id, title, artists, durationSeconds, musicVideoType = OMV) {
  return {id, title, artists, durationSeconds, musicVideoType};
}

// Real YouTube Music video search results, November 2026.
const christmasResults = [
  video(
    "aAkMkVFwAoo",
    "All I Want for Christmas Is You (Make My Wish Come True Edition)",
    ["Mariah Carey"],
    243,
  ),
  video(
    "NZyQPImqiC4",
    "Mariah Carey - All I Want For Christmas Is You - Connie Talbot (Cover)",
    ["CONNIE TALBOT"],
    286,
  ),
  video(
    "-egV5pEIZ2g",
    "All I Want for Christmas Is You - Mariah Carey (Lyrics)",
    ["TuneMe "],
    242,
    UGC,
  ),
];

const christmas = {
  id: "fRyhqobl0sk",
  title: "All I Want for Christmas Is You",
  artist: "Mariah Carey",
  durationSeconds: 241,
};

test("finds the official video despite a bracketed edition", () => {
  assert.equal(pickMusicVideo(christmas, christmasResults)?.id, "aAkMkVFwAoo");
});

test("rejects covers, other artists and non-official uploads", () => {
  assert.equal(isMusicVideoMatch(christmas, christmasResults[1]), false);
  assert.equal(isMusicVideoMatch(christmas, christmasResults[2]), false);
});

test("rejects visualizers, edits and remixes", () => {
  const respekt = {
    id: "song",
    title: "RESPEKT",
    artist: "Sido & Shindy",
    durationSeconds: 165,
  };
  assert.equal(
    pickMusicVideo(respekt, [
      video(
        "gZ4SGPH7lJk",
        "Sido x Shindy - RESPEKT [Visualizer]",
        ["Sido"],
        166,
      ),
    ]),
    undefined,
  );

  const atemlos = {
    id: "song",
    title: "Atemlos durch die Nacht",
    artist: "Helene Fischer",
    durationSeconds: 220,
  };
  assert.equal(
    pickMusicVideo(atemlos, [
      video(
        "haECT-SerHk",
        "Atemlos durch die Nacht (A|class Kuduro Edit)",
        ["Helene Fischer"],
        219,
      ),
      video("2czABFw6RnE", "Atemlos durch die Nacht", ["Helene Fischer"], 218),
    ])?.id,
    "2czABFw6RnE",
  );
});

test("accepts a rendition word that is part of the song title", () => {
  assert.equal(
    isMusicVideoMatch(
      {id: "song", title: "Runaway (Live)", artist: "AURORA"},
      video("live", "Runaway (Live)", ["AURORA"], 250),
    ),
    true,
  );
});

test("matches featured artists and 'Artist - Title' uploads", () => {
  assert.equal(
    isMusicVideoMatch(
      {
        id: "song",
        title: "Uptown Funk",
        artist: "Mark Ronson",
        durationSeconds: 270,
      },
      video(
        "OPf0YbXqDm0",
        "Uptown Funk (feat. Bruno Mars)",
        ["Mark Ronson"],
        271,
      ),
    ),
    true,
  );
  assert.equal(
    isMusicVideoMatch(
      {id: "song", title: "Despacito", artist: "Luis Fonsi & Daddy Yankee"},
      video(
        "x",
        "Luis Fonsi - Despacito ft. Daddy Yankee",
        ["Luis Fonsi"],
        229,
      ),
    ),
    true,
  );
});

test("rejects videos whose length would shift the position too far", () => {
  const despacito = {
    id: "song",
    title: "Despacito",
    artist: "Luis Fonsi & Daddy Yankee",
    durationSeconds: 229,
  };
  // The official video runs 53 s longer than the song (intro).
  assert.equal(
    isMusicVideoMatch(
      despacito,
      video("kJQP7kiw5Fk", "Despacito", ["Luis Fonsi", "Daddy Yankee"], 282),
    ),
    false,
  );
  // Within 30 s, or 20 % of a long song, the video is still taken.
  assert.equal(
    isMusicVideoMatch(
      {...despacito, durationSeconds: 259},
      video("v", "Despacito", ["Luis Fonsi"], 280),
    ),
    true,
  );
});

test("never offers the song itself or a song without artist", () => {
  assert.equal(
    isMusicVideoMatch(christmas, {...christmasResults[0], id: christmas.id}),
    false,
  );
  assert.equal(
    isMusicVideoMatch({...christmas, artist: undefined}, christmasResults[0]),
    false,
  );
});

test("normalizes accents, case and punctuation", () => {
  assert.equal(normalizeMusicText("Beyoncé & JAY-Z!"), "beyonce and jay z");
});

test("builds the query from title and artist without topic suffix", () => {
  assert.equal(
    musicVideoSearchQuery({id: "s", title: "Snowman", artist: "Sia - Topic"}),
    "Snowman Sia",
  );
});

test("reads video rows from youtubei.js search items", () => {
  const candidates = toMusicVideoCandidates([
    {type: "Message"},
    {
      type: "MusicResponsiveListItem",
      item_type: "video",
      id: "d_HlPboLRL8",
      title: "Runaway",
      authors: [{name: "AURORA"}],
      duration: {seconds: 250},
      overlay: {
        content: {
          endpoint: {
            payload: {
              watchEndpointMusicSupportedConfigs: {
                watchEndpointMusicConfig: {musicVideoType: OMV},
              },
            },
          },
        },
      },
    },
    {type: "MusicResponsiveListItem", item_type: "song", id: "song"},
  ]);

  assert.deepEqual(candidates, [
    video("d_HlPboLRL8", "Runaway", ["AURORA"], 250),
  ]);
});
