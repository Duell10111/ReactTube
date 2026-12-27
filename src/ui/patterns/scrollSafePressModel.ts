export interface TouchPoint {
  pageX: number;
  pageY: number;
}

/**
 * Finger travel in points above which a touch no longer counts as a tap. It
 * sits below the 8 to 10 points at which the native scroll views start to
 * scroll: a swipe that stays under that limit never cancels the press.
 */
export const tapMovementTolerance = 6;

/**
 * Delays the pressed highlight, so cards do not flash when a scroll starts on
 * them. A quicker tap still fires on release.
 */
export const pressHighlightDelayMs = 100;

/**
 * Whether a press should be dropped because the finger moved. Presses without
 * coordinates come from a screen reader or a TV remote and always count.
 */
export function isPressFromMovedTouch(
  start: TouchPoint | null,
  end: Partial<TouchPoint> | undefined,
): boolean {
  if (!start || end?.pageX === undefined || end.pageY === undefined) {
    return false;
  }
  return (
    Math.hypot(end.pageX - start.pageX, end.pageY - start.pageY) >
    tapMovementTolerance
  );
}
