import assert from "node:assert/strict";
import test from "node:test";

import {isWatchHistoryPaused} from "../src/extraction/historyControls.ts";

const page = toggle => ({
  contents: {items: [{buttonRenderer: {}}, {toggleButtonRenderer: toggle}]},
});
const pause = {pauseWatchHistoryEndpoint: {}};
const resume = {resumeWatchHistoryEndpoint: {}};

test("reads the paused state from the pause button", () => {
  assert.equal(
    isWatchHistoryPaused(
      page({isToggled: false, defaultServiceEndpoint: pause}),
    ),
    false,
  );
  assert.equal(
    isWatchHistoryPaused(
      page({isToggled: true, defaultServiceEndpoint: pause}),
    ),
    true,
  );
});

test("reads the paused state when the button starts as resume", () => {
  assert.equal(
    isWatchHistoryPaused(
      page({isToggled: false, defaultServiceEndpoint: resume}),
    ),
    true,
  );
  assert.equal(
    isWatchHistoryPaused(
      page({isToggled: true, defaultServiceEndpoint: resume}),
    ),
    false,
  );
});

test("knows no state without the pause button", () => {
  assert.equal(isWatchHistoryPaused(page({isToggled: true})), undefined);
  assert.equal(isWatchHistoryPaused(undefined), undefined);
});
