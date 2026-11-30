import assert from "node:assert/strict";
import test from "node:test";

import {
  MINI_DRAG_DISTANCE,
  MINI_PLAYER_HEIGHT,
  MINI_SWIPE_CLOSE_DISTANCE,
  SNAP_VELOCITY,
  getDragProgress,
  getMiniDragAxis,
  getMiniPlayerBottom,
  getMiniVideoWidth,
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
import {appChromeMetrics} from "../src/ui/layout/appShell.ts";

const TRAVEL = 600;

function openSession(videoId = "a") {
  return reduceVideoSession(initialVideoSessionState, {
    type: "open",
    target: {videoId},
  });
}

test("the mini player is as tall as the music mini player", () => {
  assert.equal(MINI_PLAYER_HEIGHT, appChromeMetrics.miniPlayerHeight);
  assert.equal(getMiniVideoWidth(16 / 9), Math.round((64 * 16) / 9));
});

test("the mini player rests on the tab bar only where there is one", () => {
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
  assert.equal(getSheetTravel(800, 83), 800 - 83 - MINI_PLAYER_HEIGHT);
});

test("dragging the expanded player follows the finger within bounds", () => {
  assert.equal(getDragProgress(0, TRAVEL), 0);
  assert.equal(getDragProgress(300, TRAVEL), 0.5);
  assert.equal(getDragProgress(-50, TRAVEL), 0);
  assert.equal(getDragProgress(900, TRAVEL), 1);
  // Pulling the mini player up opens it from the other end.
  assert.equal(getDragProgress(-300, TRAVEL, "mini"), 0.5);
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

test("a mini player drag locks to the axis it starts on", () => {
  assert.equal(getMiniDragAxis(2, 3), undefined);
  assert.equal(getMiniDragAxis(30, 5), "horizontal");
  assert.equal(getMiniDragAxis(5, -30), "vertical");
});

test("up expands, down and sideways close the mini player", () => {
  const release = input =>
    resolveMiniDragRelease({
      translationX: 0,
      translationY: 0,
      velocityX: 0,
      velocityY: 0,
      ...input,
    });

  assert.equal(
    release({axis: "vertical", translationY: -MINI_DRAG_DISTANCE}),
    "expand",
  );
  assert.equal(
    release({axis: "vertical", translationY: -10, velocityY: -SNAP_VELOCITY}),
    "expand",
  );
  assert.equal(
    release({axis: "vertical", translationY: MINI_DRAG_DISTANCE}),
    "close",
  );
  assert.equal(release({axis: "vertical", translationY: 20}), "stay");
  assert.equal(
    release({axis: "horizontal", translationX: -MINI_SWIPE_CLOSE_DISTANCE}),
    "close",
  );
  assert.equal(
    release({axis: "horizontal", translationX: 30, velocityX: SNAP_VELOCITY}),
    "close",
  );
  // A fling against the drag direction springs back.
  assert.equal(
    release({axis: "horizontal", translationX: 30, velocityX: -SNAP_VELOCITY}),
    "stay",
  );
  assert.equal(release({axis: undefined}), "stay");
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
