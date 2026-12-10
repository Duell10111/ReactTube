import assert from "node:assert/strict";
import test from "node:test";

import {playbackClock} from "./helpers/playbackClock.mjs";
import {
  AIRPLAY_HANDOFF_TIMEOUT_MS,
  AirPlayHandoffMonitor,
  airPlayPlaybackOrder,
  canHandOffToAirPlay,
  decideExternalPlayback,
  preferAirPlaySteps,
} from "../src/utils/airplay/AirPlayPlayback.ts";
import {
  INACTIVE_AIRPLAY_ROUTE,
  toAirPlayRouteState,
} from "../src/utils/airplay/AirPlayRouteState.ts";

const youtubeHls = {
  kind: "youtube-hls",
  uri: "https://manifest.googlevideo.com/api/manifest/hls_variant/x.m3u8",
};
const progressive = {
  kind: "progressive",
  uri: "https://rr1---sn-abc.googlevideo.com/videoplayback?ip=1.2.3.4",
};
const generated = {
  kind: "generated-hls",
  uri: "data:application/vnd.apple.mpegurl;base64,I0VYVE0zVQ==",
};
const sabr = {
  kind: "sabr-hls",
  uri: "http://127.0.0.1:49152/sabr/t/master.m3u8",
};

test("hands off sources the Apple TV can fetch itself", () => {
  assert.equal(canHandOffToAirPlay(youtubeHls), true);
  assert.equal(canHandOffToAirPlay(progressive), true);
  assert.equal(
    canHandOffToAirPlay({kind: "progressive", uri: "file:///var/x/video.mp4"}),
    true,
  );
});

test("keeps phone-only sources local", () => {
  assert.equal(canHandOffToAirPlay(generated), false);
  assert.equal(canHandOffToAirPlay(sabr), false);
  assert.equal(canHandOffToAirPlay({kind: "vlc", uri: youtubeHls.uri}), false);
  assert.equal(canHandOffToAirPlay(undefined), false);
});

test("rejects loopback URLs even for handoff-capable kinds", () => {
  for (const uri of [
    "http://127.0.0.1:8080/a.m3u8",
    "http://localhost/a.m3u8",
    "http://[::1]:9000/a.m3u8",
    "http://user@LOCALHOST:1/a",
  ]) {
    assert.equal(canHandOffToAirPlay({kind: "youtube-hls", uri}), false, uri);
  }
  assert.equal(
    canHandOffToAirPlay({kind: "youtube-hls", uri: "data:,x"}),
    false,
  );
});

test("moves handoff-capable steps first and keeps their order", () => {
  assert.deepEqual(
    preferAirPlaySteps([sabr, generated, progressive, youtubeHls]),
    [progressive, youtubeHls, sabr, generated],
  );
  assert.deepEqual(preferAirPlaySteps([generated]), [generated]);
});

test("puts HLS and progressive first in the automatic order", () => {
  assert.deepEqual(
    airPlayPlaybackOrder(["hls", "hlsLocal", "hlsLocalAv1", "sabr", "http"]),
    ["hls", "http", "hlsLocal", "hlsLocalAv1", "sabr"],
  );
  assert.deepEqual(airPlayPlaybackOrder(["hlsLocal", "http"]), [
    "http",
    "hlsLocal",
  ]);
});

test("falls back to local playback only once AirPlay was requested", () => {
  assert.deepEqual(
    decideExternalPlayback({
      requested: false,
      incompatibleSource: true,
      handoffFailed: false,
    }),
    {allowExternalPlayback: true, suggestMirroring: false},
  );
  assert.deepEqual(
    decideExternalPlayback({
      requested: true,
      incompatibleSource: false,
      handoffFailed: false,
    }),
    {allowExternalPlayback: true, suggestMirroring: false},
  );
  for (const reason of ["incompatibleSource", "handoffFailed"]) {
    assert.deepEqual(
      decideExternalPlayback({
        requested: true,
        incompatibleSource: false,
        handoffFailed: false,
        [reason]: true,
      }),
      {allowExternalPlayback: false, suggestMirroring: true},
      reason,
    );
  }
});

function monitor() {
  const clock = playbackClock();
  let failures = 0;
  const guard = new AirPlayHandoffMonitor({
    clock,
    onFailure: () => failures++,
  });
  return {guard, clock, failures: () => failures};
}

test("reports a handoff whose position never moves", () => {
  const {guard, clock, failures} = monitor();
  guard.setExternal(true);
  guard.progress(30);
  clock.advance(AIRPLAY_HANDOFF_TIMEOUT_MS - 1);
  guard.progress(30);
  assert.equal(failures(), 0);
  clock.advance(1);
  assert.equal(failures(), 1);
  clock.advance(AIRPLAY_HANDOFF_TIMEOUT_MS);
  assert.equal(failures(), 1);
});

test("accepts a handoff once the position advances", () => {
  const {guard, clock, failures} = monitor();
  guard.setExternal(true);
  guard.progress(30);
  clock.advance(2_000);
  guard.progress(31);
  clock.advance(AIRPLAY_HANDOFF_TIMEOUT_MS * 2);
  assert.equal(failures(), 0);
  // Later errors belong to the playback watchdog.
  guard.error();
  assert.equal(failures(), 0);
});

test("does not count paused time or local playback", () => {
  const {guard, clock, failures} = monitor();
  guard.progress(1);
  guard.progress(2);
  clock.advance(AIRPLAY_HANDOFF_TIMEOUT_MS * 2);
  guard.setExternal(true);
  guard.setPaused(true);
  clock.advance(AIRPLAY_HANDOFF_TIMEOUT_MS * 2);
  assert.equal(failures(), 0);
  guard.setPaused(false);
  clock.advance(AIRPLAY_HANDOFF_TIMEOUT_MS);
  assert.equal(failures(), 1);
});

test("an error during the handoff fails it at once", () => {
  const {guard, failures} = monitor();
  guard.error();
  assert.equal(failures(), 0);
  guard.setExternal(true);
  guard.error();
  assert.equal(failures(), 1);
});

test("a reset judges the next source on its own", () => {
  const {guard, clock, failures} = monitor();
  guard.setExternal(true);
  clock.advance(AIRPLAY_HANDOFF_TIMEOUT_MS);
  assert.equal(failures(), 1);
  guard.reset();
  clock.advance(AIRPLAY_HANDOFF_TIMEOUT_MS);
  assert.equal(failures(), 2);
  guard.dispose();
});

test("maps the native route state", () => {
  assert.deepEqual(toAirPlayRouteState(undefined), INACTIVE_AIRPLAY_ROUTE);
  assert.deepEqual(
    toAirPlayRouteState({
      airPlayActive: true,
      routeName: "Living Room",
      externalDisplayConnected: false,
      screenCaptured: false,
      routesDetected: false,
    }),
    {
      airPlayActive: true,
      routeName: "Living Room",
      mirroring: false,
      routesDetected: true,
    },
  );
});

test("treats a captured screen as mirroring only with an AirPlay route", () => {
  const recording = toAirPlayRouteState({
    airPlayActive: false,
    routeName: "Stale",
    externalDisplayConnected: false,
    screenCaptured: true,
    routesDetected: true,
  });
  assert.equal(recording.mirroring, false);
  assert.equal(recording.routeName, undefined);
  assert.equal(
    toAirPlayRouteState({airPlayActive: true, screenCaptured: true}).mirroring,
    true,
  );
  assert.equal(
    toAirPlayRouteState({externalDisplayConnected: true}).mirroring,
    true,
  );
});
