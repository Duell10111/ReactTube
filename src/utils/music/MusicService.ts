import TrackPlayer, {Event} from "@rntp/player";

import LOGGER from "../Logger";

let isPlaybackSessionRegistered = false;

export default function musicPlaybackSession(): void {
  // Play/pause and seek run natively; next/previous are answered in JS by
  // MusicPlayerContext, because only it knows the playlist. Without a mounted
  // React tree (e.g. after swiping the app away) only the native commands
  // remain; the session stays registered for diagnostics.
  TrackPlayer.addEventListener(Event.PlaybackError, ({code, message}) => {
    LOGGER.error(`Music playback failed (${code}): ${message}`);
  });
}

export function registerMusicPlaybackSession(): void {
  if (isPlaybackSessionRegistered) {
    return;
  }

  try {
    TrackPlayer.registerPlaybackSession(musicPlaybackSession);
    isPlaybackSessionRegistered = true;
  } catch (error) {
    LOGGER.error("Music playback session registration failed: ", error);
  }
}
