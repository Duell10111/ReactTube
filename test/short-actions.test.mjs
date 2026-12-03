import assert from "node:assert/strict";
import test from "node:test";

import {
  getShortLikeCount,
  getShortOverlayFrame,
  getShortShareUrl,
  shouldShortFillScreen,
} from "../src/components/shorts/phone/shortActionsModel.ts";

test("applies only the change in rating to the fetched like count", () => {
  assert.equal(getShortLikeCount(100, false, false), 100);
  assert.equal(getShortLikeCount(100, false, true), 101);
  // The fetched count already includes a like given before.
  assert.equal(getShortLikeCount(100, true, true), 100);
  assert.equal(getShortLikeCount(100, true, false), 99);
  assert.equal(getShortLikeCount(0, true, false), 0);
  assert.equal(getShortLikeCount(undefined, false, true), undefined);
});

test("links to the short on YouTube", () => {
  assert.equal(
    getShortShareUrl("KgAixM-DtuM"),
    "https://www.youtube.com/shorts/KgAixM-DtuM",
  );
});

test("fills the screen with a portrait short but not a landscape one", () => {
  const phone = {width: 393, height: 852};
  assert.equal(shouldShortFillScreen({width: 1080, height: 1920}, phone), true);
  assert.equal(
    shouldShortFillScreen({width: 1920, height: 1080}, phone),
    false,
  );
  // A square-ish portrait frame would lose too much of its sides.
  assert.equal(shouldShortFillScreen({width: 900, height: 1000}, phone), false);
  assert.equal(shouldShortFillScreen(undefined, phone), false);
});

test("fits a portrait short on a landscape viewport instead of cropping it", () => {
  const short = {width: 1080, height: 1920};
  // Filling a rotated tablet or phone would cut most of the top and bottom.
  assert.equal(shouldShortFillScreen(short, {width: 1194, height: 834}), false);
  assert.equal(shouldShortFillScreen(short, {width: 852, height: 393}), false);
  // A portrait tablet is a little wider than the short; it still fills.
  assert.equal(shouldShortFillScreen(short, {width: 834, height: 1194}), true);
});

test("limits the overlay to the picture of a fitted short", () => {
  const short = {width: 1080, height: 1920};
  // A rotated tablet: the picture is 834 * 9 / 16 wide, centred.
  const tablet = {width: 1194, height: 834};
  const frame = getShortOverlayFrame(short, tablet, false);
  assert.equal(frame.width, 469.125);
  assert.equal(frame.left, (1194 - 469.125) / 2);
  // A rotated phone: the picture is too narrow for the controls.
  assert.deepEqual(
    getShortOverlayFrame(short, {width: 852, height: 393}, false),
    {left: 246, width: 360},
  );
  // A filling short or an unknown frame size keeps the whole viewport.
  assert.deepEqual(getShortOverlayFrame(short, tablet, true), {
    left: 0,
    width: 1194,
  });
  assert.deepEqual(getShortOverlayFrame(undefined, tablet, false), {
    left: 0,
    width: 1194,
  });
  // A landscape short wider than the viewport never exceeds it.
  assert.deepEqual(
    getShortOverlayFrame(
      {width: 1920, height: 1080},
      {width: 393, height: 852},
      false,
    ),
    {left: 0, width: 393},
  );
});
