type Raw = Record<string, any>;

export type HistoryAction = "pause" | "resume" | "clear";

/**
 * Addresses of the history commands. The TV history page names the commands
 * without an address, so YouTube.js cannot send them on its own.
 */
export const historyActionPaths: Record<HistoryAction, string> = {
  pause: "/history/pause_watch_history",
  resume: "/history/resume_watch_history",
  clear: "/history/clear_watch_history",
};

function findToggle(node: unknown): Raw | undefined {
  if (!node || typeof node !== "object") {
    return undefined;
  }
  const toggle = (node as Raw).toggleButtonRenderer;
  if (
    toggle?.defaultServiceEndpoint?.pauseWatchHistoryEndpoint ||
    toggle?.defaultServiceEndpoint?.resumeWatchHistoryEndpoint
  ) {
    return toggle;
  }
  for (const value of Object.values(node)) {
    const found = findToggle(value);
    if (found) {
      return found;
    }
  }
  return undefined;
}

/**
 * Whether the account's watch history is paused, read from the pause button of
 * the raw TV history page. Undefined when the page has no such button.
 */
export function isWatchHistoryPaused(page: unknown): boolean | undefined {
  const toggle = findToggle(page);
  if (!toggle) {
    return undefined;
  }
  const offersPause =
    toggle.defaultServiceEndpoint.pauseWatchHistoryEndpoint !== undefined;
  return offersPause === (toggle.isToggled === true);
}
