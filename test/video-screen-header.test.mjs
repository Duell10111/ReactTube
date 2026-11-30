import assert from "node:assert/strict";
import test from "node:test";

import {isOverlayPlayerEnabled} from "../src/hooks/video/videoScreenHeader.ts";

test("treats VLC as running under the overlay", () => {
  assert.equal(isOverlayPlayerEnabled({ownOverlayEnabled: true}), true);
  assert.equal(isOverlayPlayerEnabled({vlcEnabled: true}), true);
  assert.equal(isOverlayPlayerEnabled({}), false);
});
