import assert from "node:assert/strict";
import test from "node:test";

import {
  DEFAULT_MINI_CORNER,
  MINI_PLAYER_MARGIN,
  SNAP_VELOCITY,
  getDragProgress,
  getMiniCornerPosition,
  getMiniPlayerBottom,
  getMiniPlayerSize,
  getNearestMiniCorner,
  getPlaybackFraction,
  getSheetTravel,
  resolveExpandedDragRelease,
  resolveMiniDragRelease,
  showsTabBar,
} from "../src/components/video/phone/miniPlayerModel.ts";
import {
  initialVideoSessionState,
  opensInVideoSession,
  reduceVideoSession,
  shouldCloseSessionForMusic,
  shouldYieldToNavigation,
  showsMusicMiniPlayer,
} from "../src/context/videoSessionModel.ts";

const TRAVEL = 600;

// An iPhone-sized screen: 402 x 874 points, header ending at 118, tab bar 83.
const BOUNDS = {screen: {width: 402, height: 874}, top: 118, bottom: 83};
const MINI = getMiniPlayerSize(402, 16 / 9);
const STILL = {x: 0, y: 0};

function openSession(videoId = "a") {
  return reduceVideoSession(initialVideoSessionState, {
    type: "open",
    target: {videoId},
  });
}

test("the mini player is half the phone width at the video's ratio", () => {
  assert.deepEqual(MINI, {width: 201, height: 113});
  // A tablet keeps it from growing too large.
  assert.equal(getMiniPlayerSize(1366, 16 / 9).width, 360);
  // A narrow window still gets a usable player, never wider than itself.
  assert.equal(getMiniPlayerSize(280, 16 / 9).width, 160);
  assert.equal(getMiniPlayerSize(120, 16 / 9).width, 120);
  // A missing ratio falls back to 16:9.
  assert.equal(getMiniPlayerSize(402, 0).height, 113);
});

test("the mini player keeps clear of the tab bar only where there is one", () => {
  assert.equal(showsTabBar("Home"), true);
  assert.equal(showsTabBar("ChannelScreen"), false);
  assert.equal(showsTabBar("Search"), false);
  assert.equal(
    getMiniPlayerBottom({
      tabBarVisible: true,
      tabBarHeight: 83,
      safeAreaBottom: 34,
    }),
    83,
  );
  assert.equal(
    getMiniPlayerBottom({
      tabBarVisible: false,
      tabBarHeight: 83,
      safeAreaBottom: 34,
    }),
    34,
  );
  // Not measured yet: the safe area is the best guess.
  assert.equal(
    getMiniPlayerBottom({
      tabBarVisible: true,
      tabBarHeight: 0,
      safeAreaBottom: 34,
    }),
    34,
  );
});

test("the four corners sit inside the header, tab bar, and screen edges", () => {
  const m = MINI_PLAYER_MARGIN;
  assert.equal(DEFAULT_MINI_CORNER, "bottomRight");
  assert.deepEqual(getMiniCornerPosition("topLeft", BOUNDS, MINI), {
    x: m,
    y: 118 + m,
  });
  assert.deepEqual(getMiniCornerPosition("topRight", BOUNDS, MINI), {
    x: 402 - 201 - m,
    y: 118 + m,
  });
  assert.deepEqual(getMiniCornerPosition("bottomLeft", BOUNDS, MINI), {
    x: m,
    y: 874 - 83 - 113 - m,
  });
  assert.deepEqual(getMiniCornerPosition("bottomRight", BOUNDS, MINI), {
    x: 402 - 201 - m,
    y: 874 - 83 - 113 - m,
  });
  // Without room between header and bottom the player stays below the header.
  const cramped = {screen: {width: 402, height: 300}, top: 118, bottom: 83};
  assert.equal(getMiniCornerPosition("bottomLeft", cramped, MINI).y, 118 + m);
});

test("a released mini player settles in the corner it is closest to", () => {
  const corner = (x, y, velocity = STILL) =>
    getNearestMiniCorner({x, y}, velocity, BOUNDS, MINI);
  assert.equal(corner(10, 130), "topLeft");
  assert.equal(corner(190, 130), "topRight");
  assert.equal(corner(10, 600), "bottomLeft");
  assert.equal(corner(190, 600), "bottomRight");
  // A flick carries it over to the other side.
  assert.equal(corner(10, 600, {x: SNAP_VELOCITY * 2, y: 0}), "bottomRight");
  assert.equal(corner(190, 600, {x: 0, y: -SNAP_VELOCITY * 3}), "topRight");
});

test("throwing the mini player past a side edge closes it", () => {
  const release = (x, velocity = STILL) =>
    resolveMiniDragRelease({x, y: 600}, velocity, BOUNDS, MINI);
  assert.deepEqual(release(-120), {type: "close", direction: "left"});
  assert.deepEqual(release(402 - 201 + 120), {
    type: "close",
    direction: "right",
  });
  assert.deepEqual(release(-50, {x: -SNAP_VELOCITY * 2, y: 0}), {
    type: "close",
    direction: "left",
  });
  // Barely over the edge, a fast throw from the other corner stays.
  assert.deepEqual(release(-5, {x: -SNAP_VELOCITY * 3, y: 0}), {
    type: "corner",
    corner: "bottomLeft",
  });
  // Partly off screen without a throw it comes back.
  assert.deepEqual(release(-60), {type: "corner", corner: "bottomLeft"});
  // A fast fling across the screen moves it to the other side, not away.
  assert.deepEqual(release(150, {x: SNAP_VELOCITY * 2, y: 0}), {
    type: "corner",
    corner: "bottomRight",
  });
});

test("dragging the expanded player follows the finger within bounds", () => {
  assert.equal(getSheetTravel(BOUNDS), 874 - 83 - 118);
  assert.equal(getDragProgress(0, TRAVEL), 0);
  assert.equal(getDragProgress(300, TRAVEL), 0.5);
  assert.equal(getDragProgress(-50, TRAVEL), 0);
  assert.equal(getDragProgress(900, TRAVEL), 1);
});

test("a released drag snaps by distance or by a fling", () => {
  assert.equal(resolveExpandedDragRelease(50, 0, TRAVEL), "expanded");
  assert.equal(resolveExpandedDragRelease(TRAVEL * 0.4, 0, TRAVEL), "mini");
  assert.equal(resolveExpandedDragRelease(40, SNAP_VELOCITY, TRAVEL), "mini");
  // A fling back up keeps it open even after a long drag.
  assert.equal(
    resolveExpandedDragRelease(TRAVEL * 0.5, -SNAP_VELOCITY, TRAVEL),
    "expanded",
  );
});

test("the progress line stays within the bar", () => {
  assert.equal(getPlaybackFraction(30, 120), 0.25);
  assert.equal(getPlaybackFraction(200, 120), 1);
  assert.equal(getPlaybackFraction(10, 0), 0);
  assert.equal(getPlaybackFraction(Number.NaN, 120), 0);
});

test("opening starts an expanded session", () => {
  const state = openSession();
  assert.equal(state.session?.presentation, "expanded");
  assert.equal(state.session?.target.videoId, "a");
  assert.equal(state.session?.id, 1);
});

test("minimize, expand, and close move the session", () => {
  let state = openSession();
  state = reduceVideoSession(state, {type: "minimize", allowed: true});
  assert.equal(state.session?.presentation, "mini");
  state = reduceVideoSession(state, {type: "expand"});
  assert.equal(state.session?.presentation, "expanded");
  state = reduceVideoSession(state, {type: "close"});
  assert.equal(state.session, undefined);
  // A later session is a new one.
  state = reduceVideoSession(state, {type: "open", target: {videoId: "b"}});
  assert.equal(state.session?.id, 2);
});

test("the native controls never minimize", () => {
  const state = reduceVideoSession(openSession(), {
    type: "minimize",
    allowed: false,
  });
  assert.equal(state.session?.presentation, "expanded");
});

test("opening another video replaces it in the same session", () => {
  let state = reduceVideoSession(openSession(), {
    type: "minimize",
    allowed: true,
  });
  state = reduceVideoSession(state, {
    type: "open",
    target: {videoId: "b", startSeconds: 12},
  });
  assert.equal(state.session?.id, 1);
  assert.equal(state.session?.target.videoId, "b");
  assert.equal(state.session?.presentation, "expanded");
});

test("opening the running video only expands it", () => {
  const mini = reduceVideoSession(openSession(), {
    type: "minimize",
    allowed: true,
  });
  const state = reduceVideoSession(mini, {
    type: "open",
    target: {videoId: "a", startSeconds: 99},
  });
  assert.equal(state.session?.presentation, "expanded");
  assert.equal(state.session?.target.startSeconds, undefined);
});

test("a link with a timestamp jumps within the running video", () => {
  const mini = reduceVideoSession(openSession(), {
    type: "minimize",
    allowed: true,
  });
  const link = {
    type: "open",
    target: {videoId: "a", startSeconds: 99},
    seekIfPlaying: true,
  };
  const first = reduceVideoSession(mini, link);
  assert.equal(first.session?.presentation, "expanded");
  assert.deepEqual(first.session?.seekRequest, {seconds: 99});
  // The same link again is a new request.
  const second = reduceVideoSession(first, link);
  assert.notEqual(second.session?.seekRequest, first.session?.seekRequest);

  const untimed = reduceVideoSession(openSession(), {
    type: "open",
    target: {videoId: "a"},
    seekIfPlaying: true,
  });
  assert.equal(untimed.session?.seekRequest, undefined);

  const next = reduceVideoSession(second, {
    type: "replace",
    target: {videoId: "b"},
  });
  assert.equal(next.session?.seekRequest, undefined);
});

test("autoplay replaces the video and keeps the mini player", () => {
  const mini = reduceVideoSession(openSession(), {
    type: "minimize",
    allowed: true,
  });
  const state = reduceVideoSession(mini, {
    type: "replace",
    target: {videoId: "next"},
  });
  assert.equal(state.session?.target.videoId, "next");
  assert.equal(state.session?.presentation, "mini");
});

test("music that starts ends the video session", () => {
  assert.equal(shouldCloseSessionForMusic(false, true, true), true);
  assert.equal(shouldCloseSessionForMusic(true, true, true), false);
  assert.equal(shouldCloseSessionForMusic(false, true, false), false);
  assert.equal(shouldCloseSessionForMusic(true, false, true), false);
  assert.equal(showsMusicMiniPlayer(true, true), false);
  assert.equal(showsMusicMiniPlayer(true, false), true);
  assert.equal(showsMusicMiniPlayer(false, false), false);
});

test("only phone videos open in the session; TV and shorts use the route", () => {
  assert.equal(opensInVideoSession({isTV: false}), true);
  assert.equal(opensInVideoSession({isTV: false, reel: true}), false);
  assert.equal(opensInVideoSession({isTV: true}), false);
});

test("the expanded player yields to a screen that comes to the front", () => {
  const yields = (previous, next) =>
    shouldYieldToNavigation({
      previousRouteKey: previous[0],
      previousRouteName: previous[1],
      routeKey: next[0],
      routeName: next[1],
    });

  assert.equal(yields(["home", "Home"], ["ch", "ChannelScreen"]), true);
  assert.equal(yields(["ch", "ChannelScreen"], ["home", "Home"]), true);
  assert.equal(yields(["home", "Home"], ["home", "Home"]), false);
  // The video route redirects into the session and leaves again.
  assert.equal(yields(["home", "Home"], ["v", "VideoScreen"]), false);
  assert.equal(yields(["v", "VideoScreen"], ["home", "Home"]), false);
  assert.equal(yields([undefined, undefined], ["home", "Home"]), false);
});
