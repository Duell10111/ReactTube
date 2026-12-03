/**
 * Geometry and gesture decisions of the phone video mini player. Kept free of
 * React and native modules so the thresholds can be verified with Node tests.
 */

/** Gap between the floating mini player and the edges it rests against. */
export const MINI_PLAYER_MARGIN = 12;

/** Corner radius of the floating mini player. */
export const MINI_PLAYER_RADIUS = 12;

/** Height of the progress line along the bottom edge of the mini player. */
export const MINI_PLAYER_PROGRESS_HEIGHT = 2;

/** Share of the screen width the mini player takes, within its bounds. */
const MINI_PLAYER_WIDTH_RATIO = 0.5;
const MINI_PLAYER_MIN_WIDTH = 160;
const MINI_PLAYER_MAX_WIDTH = 360;

/** Share of the travel a slow drag has to cover to minimize or expand. */
export const SNAP_DISTANCE_RATIO = 0.3;

/** A fling faster than this (points per second) decides on its own. */
export const SNAP_VELOCITY = 800;

/**
 * How far ahead (seconds) a released fling is projected to pick its corner,
 * so a flick carries the player across the screen.
 */
export const FLING_PROJECTION_SECONDS = 0.15;

/**
 * Share of the mini player that has to leave the screen sideways for the
 * release to close it.
 */
export const MINI_DISMISS_OUTSIDE_RATIO = 0.5;

/**
 * Share that has to be off screen already before a throw outward counts;
 * below it a fling just carries the player to the corner on that side.
 */
export const MINI_THROW_OUTSIDE_RATIO = 0.2;

export type SheetPresentation = "expanded" | "mini";

export type MiniCorner = "topLeft" | "topRight" | "bottomLeft" | "bottomRight";

/** Where the mini player first appears, as in the YouTube app. */
export const DEFAULT_MINI_CORNER: MiniCorner = "bottomRight";

export interface Size {
  width: number;
  height: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Routes whose screen shows the bottom tab bar under the mini player. */
const TAB_BAR_ROUTES = new Set(["Home"]);

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Size of the floating mini player: about half the screen width on a phone,
 * capped on a tablet, with the height following the video's aspect ratio.
 */
export function getMiniPlayerSize(
  screenWidth: number,
  aspectRatio: number,
): Size {
  const width = Math.round(
    clamp(
      screenWidth * MINI_PLAYER_WIDTH_RATIO,
      Math.min(MINI_PLAYER_MIN_WIDTH, screenWidth),
      MINI_PLAYER_MAX_WIDTH,
    ),
  );
  const ratio = aspectRatio > 0 ? aspectRatio : 16 / 9;
  return {width, height: Math.round(width / ratio)};
}

/**
 * Whether the focused root route shows the tab bar, which the mini player
 * then stays above. Pushed screens (channel, playlist, search, ...) have none.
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
 * Height at the bottom of the screen the mini player must keep clear: the
 * tab bar where there is one, otherwise the home indicator.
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

/** The area the mini player may rest in, as insets from the screen edges. */
export interface MiniPlayerBounds {
  screen: Size;
  /** Status bar plus the screen header, which the player never covers. */
  top: number;
  /** See {@link getMiniPlayerBottom}. */
  bottom: number;
}

/** Top-left position of the mini player resting in a corner. */
export function getMiniCornerPosition(
  corner: MiniCorner,
  bounds: MiniPlayerBounds,
  size: Size,
): Point {
  const left = MINI_PLAYER_MARGIN;
  const right = bounds.screen.width - size.width - MINI_PLAYER_MARGIN;
  const top = bounds.top + MINI_PLAYER_MARGIN;
  const bottom = Math.max(
    top,
    bounds.screen.height - bounds.bottom - size.height - MINI_PLAYER_MARGIN,
  );
  return {
    x: corner === "topLeft" || corner === "bottomLeft" ? left : right,
    y: corner === "topLeft" || corner === "topRight" ? top : bottom,
  };
}

/**
 * The corner nearest to where the player is headed: its center, carried
 * ahead by the fling, decides by the screen half it lands in.
 */
export function getNearestMiniCorner(
  position: Point,
  velocity: Point,
  bounds: MiniPlayerBounds,
  size: Size,
): MiniCorner {
  const centerX =
    position.x + size.width / 2 + velocity.x * FLING_PROJECTION_SECONDS;
  const centerY =
    position.y + size.height / 2 + velocity.y * FLING_PROJECTION_SECONDS;
  const midY = (bounds.top + bounds.screen.height - bounds.bottom) / 2;
  const left = centerX < bounds.screen.width / 2;
  if (centerY < midY) {
    return left ? "topLeft" : "topRight";
  }
  return left ? "bottomLeft" : "bottomRight";
}

export type MiniDragResult =
  | {type: "close"; direction: "left" | "right"}
  | {type: "corner"; corner: MiniCorner};

/**
 * What a released drag of the mini player does. It closes once it is pulled
 * half off the left or right edge, or thrown outward while already well past
 * it; a fling within the screen only carries it to another corner.
 */
export function resolveMiniDragRelease(
  position: Point,
  velocity: Point,
  bounds: MiniPlayerBounds,
  size: Size,
): MiniDragResult {
  const overhangLeft = -position.x;
  const overhangRight = position.x + size.width - bounds.screen.width;
  const projection = velocity.x * FLING_PROJECTION_SECONDS;
  const outside = size.width * MINI_DISMISS_OUTSIDE_RATIO;
  const thrown = size.width * MINI_THROW_OUTSIDE_RATIO;
  if (
    overhangLeft >= outside ||
    (overhangLeft >= thrown && overhangLeft - projection >= outside)
  ) {
    return {type: "close", direction: "left"};
  }
  if (
    overhangRight >= outside ||
    (overhangRight >= thrown && overhangRight + projection >= outside)
  ) {
    return {type: "close", direction: "right"};
  }
  return {
    type: "corner",
    corner: getNearestMiniCorner(position, velocity, bounds, size),
  };
}

/**
 * How far a downward drag of the expanded player has to travel to reach the
 * mini player: from the top of the screen to the bottom of the resting area.
 */
export function getSheetTravel(bounds: MiniPlayerBounds): number {
  return Math.max(1, bounds.screen.height - bounds.bottom - bounds.top);
}

/** Progress (0 expanded, 1 mini) while a finger drags the expanded sheet. */
export function getDragProgress(translationY: number, travel: number): number {
  return clamp(translationY / Math.max(1, travel), 0, 1);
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
