import assert from "node:assert/strict";
import test from "node:test";

import {
  fitCover,
  getCoverAspectRatio,
} from "../src/components/music/player/musicPlayerCoverModel.ts";

test("fits square art to the shorter side of the area", () => {
  assert.deepEqual(fitCover({width: 370, height: 300}, 1), {
    width: 300,
    height: 300,
  });
  assert.deepEqual(fitCover({width: 300, height: 400}, 1), {
    width: 300,
    height: 300,
  });
});

test("keeps the ratio of wide video thumbnails", () => {
  assert.deepEqual(fitCover({width: 320, height: 400}, 16 / 9), {
    width: 320,
    height: 180,
  });
});

test("renders nothing until the area is measured", () => {
  assert.equal(fitCover({width: 0, height: 0}, 1), undefined);
  assert.equal(fitCover({width: 300, height: 300}, 0), undefined);
});

test("treats thumbnails without dimensions as square", () => {
  assert.equal(getCoverAspectRatio(undefined), 1);
  assert.equal(getCoverAspectRatio({width: 0, height: 0}), 1);
  assert.equal(getCoverAspectRatio({width: 1280, height: 720}), 1280 / 720);
});
