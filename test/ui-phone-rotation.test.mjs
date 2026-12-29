import assert from "node:assert/strict";
import test from "node:test";

import {
  ROTATION_SETTLE_MS,
  classifyDeviceOrientation,
  getPresentedFullscreen,
  getTabletPresentedFullscreen,
  getRotationFullscreenAction,
  initialRotationState,
  resumeRotation,
  smoothGravity,
  updateRotation,
} from "../src/components/video/phone/phoneRotationModel.ts";

const G = 9.81;

test("gravity along the long side is portrait, either way up", () => {
  assert.equal(classifyDeviceOrientation(0, -G, 0), "portrait");
  // Android reports the opposite sign; upside down is portrait too.
  assert.equal(classifyDeviceOrientation(0, G, 0), "portrait");
});

test("gravity along the short side is landscape, either side", () => {
  assert.equal(classifyDeviceOrientation(G, 0, 0), "landscape");
  assert.equal(classifyDeviceOrientation(-G, 0, 0), "landscape");
});

test("a phone lying flat says nothing", () => {
  assert.equal(classifyDeviceOrientation(0.5, 0.5, -G), undefined);
  assert.equal(classifyDeviceOrientation(0, 0, 0), undefined);
});

test("the band between portrait and landscape is undecided", () => {
  const angle = (45 * Math.PI) / 180;
  assert.equal(
    classifyDeviceOrientation(Math.sin(angle) * G, Math.cos(angle) * G, 0),
    undefined,
  );
  const tilted = (20 * Math.PI) / 180;
  assert.equal(
    classifyDeviceOrientation(Math.sin(tilted) * G, Math.cos(tilted) * G, 0),
    "portrait",
  );
});

/** Gravity of a phone turned by `turn` and tilted back by `tilt` degrees. */
function held(turn, tilt) {
  const t = (turn * Math.PI) / 180;
  const b = (tilt * Math.PI) / 180;
  const planar = Math.cos(b) * G;
  return [Math.sin(t) * planar, -Math.cos(t) * planar, -Math.sin(b) * G];
}

test("a phone tilted back as on the sofa is still recognised", () => {
  assert.equal(classifyDeviceOrientation(...held(0, 65)), "portrait");
  assert.equal(classifyDeviceOrientation(...held(90, 65)), "landscape");
});

test("a phone almost flat on the table says nothing", () => {
  assert.equal(classifyDeviceOrientation(...held(90, 75)), undefined);
});

test("smoothing starts with the first sample", () => {
  const sample = {x: 1, y: -G, z: 0};
  assert.deepEqual(smoothGravity(undefined, sample), sample);
});

test("a short jolt of the hand does not flip a portrait reading", () => {
  let gravity = smoothGravity(undefined, {x: 0, y: -G, z: 0});
  // One sample of strong sideways acceleration, as when the phone is bumped.
  gravity = smoothGravity(gravity, {x: 2 * G, y: -G, z: 0});
  // Unsmoothed this sample alone reads as landscape (63°).
  assert.equal(classifyDeviceOrientation(2 * G, -G, 0), "landscape");
  // Smoothed it stays in the undecided band, which keeps portrait.
  assert.notEqual(
    classifyDeviceOrientation(gravity.x, gravity.y, gravity.z),
    "landscape",
  );
});

test("a held landscape turn comes through the smoothing quickly", () => {
  let gravity = smoothGravity(undefined, {x: 0, y: -G, z: 0});
  // Six samples at 50 ms: 300 ms after the turn.
  for (let i = 0; i < 6; i++) {
    gravity = smoothGravity(gravity, {x: G, y: 0, z: 0});
  }
  assert.equal(
    classifyDeviceOrientation(gravity.x, gravity.y, gravity.z),
    "landscape",
  );
});

function feed(samples) {
  let state = initialRotationState;
  const changes = [];
  for (const [sample, at] of samples) {
    const result = updateRotation(state, sample, at);
    state = result.state;
    if (result.changed) {
      changes.push(result.changed);
    }
  }
  return changes;
}

test("an orientation counts once it held for the settle time", () => {
  assert.deepEqual(
    feed([
      ["portrait", 0],
      ["portrait", ROTATION_SETTLE_MS],
      ["landscape", 1000],
      ["landscape", 1000 + ROTATION_SETTLE_MS - 1],
      ["landscape", 1000 + ROTATION_SETTLE_MS],
      ["landscape", 2000],
    ]),
    [
      {from: undefined, to: "portrait"},
      {from: "portrait", to: "landscape"},
    ],
  );
});

test("a short swing through landscape is ignored", () => {
  assert.deepEqual(
    feed([
      ["portrait", 0],
      ["portrait", ROTATION_SETTLE_MS],
      ["landscape", 1000],
      ["portrait", 1100],
      ["landscape", 1200],
      ["landscape", 1300],
    ]),
    [{from: undefined, to: "portrait"}],
  );
});

test("flat samples keep a pending turn pending", () => {
  assert.deepEqual(
    feed([
      ["portrait", 0],
      ["portrait", ROTATION_SETTLE_MS],
      ["landscape", 1000],
      [undefined, 1200],
      ["landscape", 1000 + ROTATION_SETTLE_MS],
    ]).at(-1),
    {from: "portrait", to: "landscape"},
  );
});

test("turning to landscape opens full screen, turning back closes it", () => {
  assert.equal(
    getRotationFullscreenAction({from: "portrait", to: "landscape"}, false),
    "enter",
  );
  assert.equal(
    getRotationFullscreenAction({from: "landscape", to: "portrait"}, true),
    "exit",
  );
});

test("a turn that matches the current state does nothing", () => {
  // Full screen opened with the button, then the phone turned to match it.
  assert.equal(
    getRotationFullscreenAction({from: "portrait", to: "landscape"}, true),
    undefined,
  );
  assert.equal(
    getRotationFullscreenAction({from: "landscape", to: "portrait"}, false),
    undefined,
  );
});

test("the first reading after opening the video is no turn", () => {
  assert.equal(
    getRotationFullscreenAction({from: undefined, to: "landscape"}, false),
    undefined,
  );
});

test("full screen waits for the interface to turn to landscape", () => {
  // Requested, still portrait: the portrait watch page stays until the turn.
  assert.equal(getPresentedFullscreen(true, false, false), false);
  assert.equal(getPresentedFullscreen(true, true, false), true);
  // A lock that never turns the interface must not block full screen.
  assert.equal(getPresentedFullscreen(true, false, true), true);
});

test("leaving full screen keeps its layout until the interface is portrait", () => {
  assert.equal(getPresentedFullscreen(false, true, false), true);
  assert.equal(getPresentedFullscreen(false, false, false), false);
  // Settled in landscape without a request, e.g. when the player opens.
  assert.equal(getPresentedFullscreen(false, true, true), false);
});

test("a tablet enters full screen after the fade and leaves at once", () => {
  assert.equal(getTabletPresentedFullscreen(true, false), false);
  assert.equal(getTabletPresentedFullscreen(true, true), true);
  assert.equal(getTabletPresentedFullscreen(false, false), false);
  assert.equal(getTabletPresentedFullscreen(false, true), false);
});

test("a phone turned while the app was away counts as turned", () => {
  const resumed = resumeRotation({settled: "landscape"});
  const pending = updateRotation(resumed, "portrait", 60_000);
  assert.equal(pending.changed, undefined);
  const settled = updateRotation(
    pending.state,
    "portrait",
    60_000 + ROTATION_SETTLE_MS,
  );
  assert.deepEqual(settled.changed, {from: "landscape", to: "portrait"});
  assert.equal(getRotationFullscreenAction(settled.changed, true), "exit");
});

test("a turn begun before the app went away has to settle again", () => {
  const resumed = resumeRotation({
    settled: "portrait",
    candidate: "landscape",
    candidateSince: 0,
  });
  assert.equal(updateRotation(resumed, "landscape", 60_000).changed, undefined);
});
