import assert from "node:assert/strict";
import test from "node:test";

import {
  clampPlaybackPosition,
  hasMusicVideo,
  shouldResumeAudioAfterVideo,
} from "../src/utils/music/MusicVideoMode.ts";

test("offers the video for music videos and user uploads", () => {
  assert.equal(hasMusicVideo("MUSIC_VIDEO_TYPE_OMV"), true);
  assert.equal(hasMusicVideo("MUSIC_VIDEO_TYPE_UGC"), true);
});

test("keeps art tracks, podcasts and unknown tracks audio-only", () => {
  assert.equal(hasMusicVideo("MUSIC_VIDEO_TYPE_ATV"), false);
  assert.equal(hasMusicVideo("MUSIC_VIDEO_TYPE_PODCAST_EPISODE"), false);
  assert.equal(hasMusicVideo(undefined), false);
});

test("resumes the song only for the track that is still selected", () => {
  assert.equal(shouldResumeAudioAfterVideo("a", "a"), true);
  assert.equal(shouldResumeAudioAfterVideo("a", "b"), false);
  assert.equal(shouldResumeAudioAfterVideo("a", undefined), false);
});

test("keeps the same second, but not past the other rendition's end", () => {
  assert.equal(clampPlaybackPosition(80, 243), 80);
  assert.equal(clampPlaybackPosition(250, 243), 242);
  assert.equal(clampPlaybackPosition(-2, 243), 0);
  assert.equal(clampPlaybackPosition(80, undefined), 80);
});
