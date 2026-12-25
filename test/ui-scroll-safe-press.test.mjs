import assert from "node:assert/strict";
import test from "node:test";

import {
  isPressFromMovedTouch,
  tapMovementTolerance,
} from "../src/ui/patterns/scrollSafePressModel.ts";

const start = {pageX: 100, pageY: 200};

test("keeps taps within the movement tolerance", () => {
  assert.equal(isPressFromMovedTouch(start, start), false);
  assert.equal(
    isPressFromMovedTouch(start, {
      pageX: 100,
      pageY: 200 + tapMovementTolerance,
    }),
    false,
  );
});

test("drops presses after a short swipe in any direction", () => {
  const distance = tapMovementTolerance + 1;
  assert.equal(
    isPressFromMovedTouch(start, {pageX: 100, pageY: 200 - distance}),
    true,
  );
  assert.equal(
    isPressFromMovedTouch(start, {pageX: 100 + distance, pageY: 200}),
    true,
  );
  // Neither axis exceeds the tolerance alone, the diagonal does.
  assert.equal(isPressFromMovedTouch(start, {pageX: 105, pageY: 205}), true);
});

test("keeps screen reader and remote presses, which have no position", () => {
  assert.equal(isPressFromMovedTouch(start, {}), false);
  assert.equal(isPressFromMovedTouch(start, undefined), false);
  assert.equal(isPressFromMovedTouch(null, start), false);
});
