import assert from "node:assert/strict";
import test from "node:test";

import {playbackFraction} from "../src/utils/music/PlaybackProgress.ts";

test("maps a position to the played share of the track", () => {
  assert.equal(playbackFraction(0, 240), 0);
  assert.equal(playbackFraction(60, 240), 0.25);
  assert.equal(playbackFraction(240, 240), 1);
});

test("clamps positions past the end", () => {
  assert.equal(playbackFraction(250, 240), 1);
});

test("stays empty while the duration is unknown", () => {
  assert.equal(playbackFraction(30, 0), 0);
  assert.equal(playbackFraction(30, Number.NaN), 0);
  assert.equal(playbackFraction(Number.NaN, 240), 0);
  assert.equal(playbackFraction(-5, 240), 0);
});
