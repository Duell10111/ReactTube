import assert from "node:assert/strict";
import test from "node:test";

import {
  LIKED_MUSIC_PLAYLIST_ID,
  createLikedMusicEntry,
  isAccountOnlyPlaylist,
  withLikedMusic,
} from "../src/hooks/music/likedMusic.ts";

const thumbnail = {url: "cover", width: 1, height: 1};

test("creates a music playlist entry for Liked music", () => {
  const entry = createLikedMusicEntry("Liked music", thumbnail);

  assert.equal(entry.id, LIKED_MUSIC_PLAYLIST_ID);
  assert.equal(entry.type, "playlist");
  assert.equal(entry.title, "Liked music");
  assert.equal(entry.thumbnailImage, thumbnail);
});

test("puts Liked music in front of the library playlists", () => {
  const likedMusic = {id: "LM"};

  assert.deepEqual(
    withLikedMusic([{id: "LC-1"}, {id: "WL"}, {id: "PL1"}], likedMusic).map(
      playlist => playlist.id,
    ),
    ["LM", "LC-1", "WL", "PL1"],
  );
});

test("keeps an existing Liked music entry instead of adding another", () => {
  const listed = {id: "LM", title: "from the feed"};
  const result = withLikedMusic([{id: "PL1"}, listed], {id: "LM"});

  assert.deepEqual(
    result.map(playlist => playlist.id),
    ["PL1", "LM"],
  );
  assert.equal(result[1], listed);
});

test("recognizes playlists only the signed-in account can read", () => {
  assert.equal(isAccountOnlyPlaylist("LM"), true);
  assert.equal(isAccountOnlyPlaylist("VLLM"), true);
  assert.equal(isAccountOnlyPlaylist("LL"), true);
  assert.equal(isAccountOnlyPlaylist("WL"), true);
  assert.equal(isAccountOnlyPlaylist("PL1D164DD1689604E7"), false);
  assert.equal(isAccountOnlyPlaylist("RDCLAK5uy_abc"), false);
});
