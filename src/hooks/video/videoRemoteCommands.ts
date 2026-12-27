/**
 * Lock screen, Control Center and headphone next/previous commands while a
 * phone video is open.
 *
 * The music player registers the system's next/previous targets once at app
 * start and receives those commands in JS. While a video is the active media,
 * it hands them to the handlers registered here instead of its own queue.
 */
export interface VideoRemoteCommandHandlers {
  next: () => void;
  previous: () => void;
}

let activeHandlers: VideoRemoteCommandHandlers | undefined;

/** Registers the open video's handlers; the returned function removes them. */
export function registerVideoRemoteCommands(
  handlers: VideoRemoteCommandHandlers,
): () => void {
  activeHandlers = handlers;
  return () => {
    if (activeHandlers === handlers) {
      activeHandlers = undefined;
    }
  };
}

export function getVideoRemoteCommands():
  | VideoRemoteCommandHandlers
  | undefined {
  return activeHandlers;
}

/**
 * How the shown video changed: `advance` through next or autoplay, `back`
 * through "previous", `open` for anything the user picked themselves.
 */
export type VideoSwap = "advance" | "back" | "open";

/** How many earlier videos "previous" can go back to. */
export const MAX_VIDEO_HISTORY = 50;

/**
 * The videos "previous" can return to after a swap away from `left`. Only a
 * chain of next/autoplay is remembered: a video the user opened starts a new
 * one, so "previous" there restarts it instead of jumping into older videos.
 */
export function updateVideoHistory<T>(
  history: readonly T[],
  left: T,
  swap: VideoSwap,
): T[] {
  switch (swap) {
    case "back":
      return [...history];
    case "open":
      return [];
    case "advance":
      return [...history, left].slice(-MAX_VIDEO_HISTORY);
  }
}

/**
 * The videos "previous" came back from, the one to return to last. "next" and
 * autoplay play them before any new pick: YouTube often suggests something
 * else when a video loads again, so its pick alone would not lead back. Like
 * the history, the list ends when the user opens a video or next leads
 * elsewhere.
 */
export function updateForwardVideos<T extends {videoId: string}>(
  forward: readonly T[],
  left: T,
  shownId: string,
  swap: VideoSwap,
): T[] {
  switch (swap) {
    case "back":
      return [...forward, left].slice(-MAX_VIDEO_HISTORY);
    case "open":
      return [];
    case "advance":
      return forward.at(-1)?.videoId === shownId ? forward.slice(0, -1) : [];
  }
}

/** How many played videos next and autoplay avoid returning to. */
export const MAX_RECENT_VIDEOS = 50;

/**
 * The videos next and autoplay pass over after a swap from `leftId` to
 * `shownId`. Going back takes both off the list: "next" may then return to
 * the video "previous" came from, also after several steps back.
 */
export function updateRecentVideoIds(
  recent: readonly string[],
  leftId: string,
  shownId: string,
  swap: VideoSwap,
): string[] {
  if (swap === "back") {
    return recent.filter(id => id !== leftId && id !== shownId);
  }
  return [...recent.filter(id => id !== leftId), leftId].slice(
    -MAX_RECENT_VIDEOS,
  );
}

/** Past this point "previous" restarts the video, as in music players. */
export const PREVIOUS_RESTART_THRESHOLD_SECONDS = 3;

/**
 * What "previous" does: restart the current video once it has played a few
 * seconds or when there is nothing to go back to, otherwise return to the
 * video played before it.
 */
export function resolvePreviousCommand(
  positionSeconds: number,
  hasPreviousVideo: boolean,
): "restart" | "previous" {
  return hasPreviousVideo &&
    positionSeconds <= PREVIOUS_RESTART_THRESHOLD_SECONDS
    ? "previous"
    : "restart";
}
