/**
 * Share of the track (0–1) that `seconds` covers. Unknown or zero durations
 * yield 0 so a bar stays empty instead of jumping to full while a track loads.
 * Runs on the UI thread inside Reanimated styles.
 */
export function playbackFraction(seconds: number, duration: number): number {
  "worklet";
  if (!(duration > 0) || !(seconds > 0)) {
    return 0;
  }
  return Math.min(1, seconds / duration);
}
