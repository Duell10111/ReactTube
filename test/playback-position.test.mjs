import assert from "node:assert/strict";
import test from "node:test";

import {
  STREAM_EXPIRY_LEAD_MS,
  isStreamExpired,
} from "../src/utils/PlaybackPosition.ts";

const NOW = 1_000_000_000;

test("stream URLs count as expired from the lead time on", () => {
  assert.equal(isStreamExpired(NOW + STREAM_EXPIRY_LEAD_MS + 1, NOW), false);
  assert.equal(isStreamExpired(NOW + STREAM_EXPIRY_LEAD_MS, NOW), true);
  assert.equal(isStreamExpired(NOW - 1, NOW), true);
});

test("sources without an expiry never expire", () => {
  assert.equal(isStreamExpired(undefined, NOW), false);
});
