import assert from "node:assert/strict";
import test from "node:test";

import {
  getVideoRemoteCommands,
  MAX_RECENT_VIDEOS,
  MAX_VIDEO_HISTORY,
  registerVideoRemoteCommands,
  resolvePreviousCommand,
  updateForwardVideos,
  updateRecentVideoIds,
  updateVideoHistory,
} from "../src/hooks/video/videoRemoteCommands.ts";

test("next and autoplay remember the video they leave", () => {
  assert.deepEqual(updateVideoHistory(["a"], "b", "advance"), ["a", "b"]);
});

test("a video the user opens starts a new chain", () => {
  // Opening a search result after a next chain must not let "previous"
  // jump back into the old chain.
  assert.deepEqual(updateVideoHistory(["a", "b"], "c", "open"), []);
});

test("going back keeps the rest of the chain", () => {
  // The caller has already taken the video it returns to off the list.
  assert.deepEqual(updateVideoHistory(["a"], "c", "back"), ["a"]);
});

test("the history keeps only the latest videos", () => {
  const full = Array.from({length: MAX_VIDEO_HISTORY}, (_, index) => index);
  const updated = updateVideoHistory(full, MAX_VIDEO_HISTORY, "advance");
  assert.equal(updated.length, MAX_VIDEO_HISTORY);
  assert.equal(updated[0], 1);
  assert.equal(updated.at(-1), MAX_VIDEO_HISTORY);
});

test("next passes over the videos it left, however they were opened", () => {
  assert.deepEqual(updateRecentVideoIds(["a"], "b", "c", "advance"), [
    "a",
    "b",
  ]);
  assert.deepEqual(updateRecentVideoIds(["a"], "b", "c", "open"), ["a", "b"]);
  // Played again: moved to the end instead of listed twice.
  assert.deepEqual(updateRecentVideoIds(["a", "b"], "a", "c", "advance"), [
    "b",
    "a",
  ]);
});

test("after going back, next can return to the videos that followed", () => {
  // a -> b -> c, then back twice.
  let recent = updateRecentVideoIds([], "a", "b", "advance");
  recent = updateRecentVideoIds(recent, "b", "c", "advance");
  recent = updateRecentVideoIds(recent, "c", "b", "back");
  assert.deepEqual(recent, ["a"]);
  recent = updateRecentVideoIds(recent, "b", "a", "back");
  assert.deepEqual(recent, []);
});

test("next leads back through the videos previous came from", () => {
  const [b, c] = [{videoId: "b"}, {videoId: "c"}];
  // a -> b -> c, back twice, then next twice.
  let forward = updateForwardVideos([], c, "b", "back");
  forward = updateForwardVideos(forward, b, "a", "back");
  assert.deepEqual(forward, [c, b]);
  forward = updateForwardVideos(forward, {videoId: "a"}, "b", "advance");
  assert.deepEqual(forward, [c]);
  forward = updateForwardVideos(forward, b, "c", "advance");
  assert.deepEqual(forward, []);
});

test("opening a video or moving on elsewhere drops the way forward", () => {
  const forward = [{videoId: "c"}, {videoId: "b"}];
  const left = {videoId: "a"};
  assert.deepEqual(updateForwardVideos(forward, left, "x", "open"), []);
  assert.deepEqual(updateForwardVideos(forward, left, "b", "open"), []);
  assert.deepEqual(updateForwardVideos(forward, left, "x", "advance"), []);
});

test("only the latest played videos are passed over", () => {
  const full = Array.from({length: MAX_RECENT_VIDEOS}, (_, i) => `v${i}`);
  const updated = updateRecentVideoIds(full, "left", "shown", "advance");
  assert.equal(updated.length, MAX_RECENT_VIDEOS);
  assert.equal(updated[0], "v1");
  assert.equal(updated.at(-1), "left");
});

test("previous goes back early in a video when there is one", () => {
  assert.equal(resolvePreviousCommand(0, true), "previous");
  assert.equal(resolvePreviousCommand(3, true), "previous");
});

test("previous restarts after a few seconds or without history", () => {
  assert.equal(resolvePreviousCommand(3.5, true), "restart");
  assert.equal(resolvePreviousCommand(120, true), "restart");
  assert.equal(resolvePreviousCommand(0, false), "restart");
});

test("only the current registration can remove the handlers", () => {
  const first = {next() {}, previous() {}};
  const second = {next() {}, previous() {}};
  const removeFirst = registerVideoRemoteCommands(first);
  const removeSecond = registerVideoRemoteCommands(second);
  // A late cleanup of the replaced video must not drop the new handlers.
  removeFirst();
  assert.equal(getVideoRemoteCommands(), second);
  removeSecond();
  assert.equal(getVideoRemoteCommands(), undefined);
});
