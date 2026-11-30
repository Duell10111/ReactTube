/**
 * Geometry and gesture decisions of the phone video mini player. Kept free of
 * React and native modules so the thresholds can be verified with Node tests.
 */

import {appChromeMetrics} from "../../../ui/layout/appShell.ts";

/** Height of the mini player strip; the same as the music mini player. */
export const MINI_PLAYER_HEIGHT = appChromeMetrics.miniPlayerHeight;

/** Height of the progress line along the bottom edge of the mini player. */
export const MINI_PLAYER_PROGRESS_HEIGHT = 2;

/** Share of the travel a slow drag has to cover to minimize or expand. */
export const SNAP_DISTANCE_RATIO = 0.3;

/** A fling faster than this (points per second) decides on its own. */
export const SNAP_VELOCITY = 800;

/** Distance a mini player drag needs to expand, close, or dismiss sideways. */
export const MINI_DRAG_DISTANCE = 48;

/** Sideways distance that closes the mini player without a fling. */
export const MINI_SWIPE_CLOSE_DISTANCE = 120;

export type SheetPresentation = "expanded" | "mini";

export type MiniDragAxis = "horizontal" | "vertical";

export type MiniDragResult = "expand" | "close" | "stay";

/** Routes whose screen shows the bottom tab bar under the mini player. */
const TAB_BAR_ROUTES = new Set(["Home"]);

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Width of the video inside the mini player for the given aspect ratio. */
export function getMiniVideoWidth(aspectRatio: number): number {
  return Math.round(MINI_PLAYER_HEIGHT * aspectRatio);
}

/**
 * Whether the focused root route shows the tab bar, which the mini player
 * then sits on. Pushed screens (channel, playlist, search, ...) have none.
 */
export function showsTabBar(rootRouteName: string | undefined): boolean {
  return rootRouteName === undefined || TAB_BAR_ROUTES.has(rootRouteName);
}

export interface MiniPlayerAnchorInput {
  tabBarVisible: boolean;
  /** Measured height of the tab bar, including its bottom safe area. */
  tabBarHeight: number;
  safeAreaBottom: number;
}

/**
 * Distance of the mini player's bottom edge from the bottom of the screen:
 * directly above the tab bar where there is one, otherwise above the home
 * indicator.
 */
export function getMiniPlayerBottom({
  tabBarVisible,
  tabBarHeight,
  safeAreaBottom,
}: MiniPlayerAnchorInput): number {
  if (tabBarVisible && tabBarHeight > 0) {
    return tabBarHeight;
  }
  return safeAreaBottom;
}

/**
 * How far the sheet travels between expanded (top of the screen) and mini
 * (resting on its anchor).
 */
export function getSheetTravel(
  screenHeight: number,
  anchorBottom: number,
): number {
  return Math.max(1, screenHeight - anchorBottom - MINI_PLAYER_HEIGHT);
}

/** Progress (0 expanded, 1 mini) while a finger drags the expanded sheet. */
export function getDragProgress(
  translationY: number,
  travel: number,
  from: SheetPresentation = "expanded",
): number {
  const start = from === "mini" ? 1 : 0;
  return clamp(start + translationY / Math.max(1, travel), 0, 1);
}

/**
 * Where the sheet settles when the finger lets go of a drag that started in
 * the expanded state. A fast fling decides by its direction, a slow drag by
 * the distance covered.
 */
export function resolveExpandedDragRelease(
  translationY: number,
  velocityY: number,
  travel: number,
): SheetPresentation {
  if (velocityY >= SNAP_VELOCITY) {
    return "mini";
  }
  if (velocityY <= -SNAP_VELOCITY) {
    return "expanded";
  }
  return translationY >= travel * SNAP_DISTANCE_RATIO ? "mini" : "expanded";
}

/**
 * The axis a mini player drag locks to, once it moved far enough to tell.
 * Sideways dismisses, up and down expand or close.
 */
export function getMiniDragAxis(
  translationX: number,
  translationY: number,
): MiniDragAxis | undefined {
  const x = Math.abs(translationX);
  const y = Math.abs(translationY);
  if (Math.max(x, y) < 8) {
    return undefined;
  }
  return x > y ? "horizontal" : "vertical";
}

/**
 * What a released drag on the mini player does: up expands, down or sideways
 * closes, anything short of the thresholds springs back.
 */
export function resolveMiniDragRelease(input: {
  axis: MiniDragAxis | undefined;
  translationX: number;
  translationY: number;
  velocityX: number;
  velocityY: number;
}): MiniDragResult {
  const {axis, translationX, translationY, velocityX, velocityY} = input;

  if (axis === "horizontal") {
    const flung =
      Math.abs(velocityX) >= SNAP_VELOCITY &&
      Math.sign(velocityX) === Math.sign(translationX);
    return flung || Math.abs(translationX) >= MINI_SWIPE_CLOSE_DISTANCE
      ? "close"
      : "stay";
  }

  if (axis === "vertical") {
    if (
      translationY <= -MINI_DRAG_DISTANCE ||
      (translationY < 0 && velocityY <= -SNAP_VELOCITY)
    ) {
      return "expand";
    }
    if (
      translationY >= MINI_DRAG_DISTANCE ||
      (translationY > 0 && velocityY >= SNAP_VELOCITY)
    ) {
      return "close";
    }
  }

  return "stay";
}

/** Share of the video played, for the progress line of the mini player. */
export function getPlaybackFraction(
  currentTime: number,
  duration: number,
): number {
  if (!(duration > 0) || !Number.isFinite(currentTime)) {
    return 0;
  }
  return clamp(currentTime / duration, 0, 1);
}
