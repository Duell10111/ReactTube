import assert from "node:assert/strict";
import test from "node:test";

import {
  getShareStartSeconds,
  getVideoShareUrl,
} from "../src/utils/videoShareLink.ts";

test("links to the video, optionally at a position", () => {
  assert.equal(getVideoShareUrl("dQw4w9WgXcQ"), "https://youtu.be/dQw4w9WgXcQ");
  assert.equal(
    getVideoShareUrl("dQw4w9WgXcQ", 83),
    "https://youtu.be/dQw4w9WgXcQ?t=83",
  );
});

test("offers the position in whole seconds once the video has played", () => {
  assert.equal(getShareStartSeconds({id: "a"}, 83.9), 83);
  assert.equal(getShareStartSeconds({id: "a"}, 4.9), undefined);
  assert.equal(getShareStartSeconds({id: "a"}, NaN), undefined);
});

test("offers no position for a running stream", () => {
  assert.equal(
    getShareStartSeconds({id: "a", livestream: true}, 500),
    undefined,
  );
});
