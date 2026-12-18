import assert from "node:assert/strict";
import test from "node:test";

import {
  getVideoRemoteCommands,
  MAX_VIDEO_HISTORY,
  registerVideoRemoteCommands,
  resolvePreviousCommand,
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
