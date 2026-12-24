import TrackPlayer, {PlayerCommand} from "@rntp/player";

import LOGGER from "../Logger";

let isMusicPlayerInitialized = false;

export function setupMusicPlayer(): boolean {
  if (isMusicPlayerInitialized) {
    return true;
  }

  try {
    TrackPlayer.setupPlayer({
      contentType: "music",
      handleAudioBecomingNoisy: true,
      audioMixing: "exclusive",
      android: {
        wakeMode: "network",
      },
    });
    TrackPlayer.setCommands({
      capabilities: [
        PlayerCommand.PlayPause,
        PlayerCommand.Seek,
        PlayerCommand.Next,
        PlayerCommand.Previous,
      ],
      // Play/pause and seek stay native, so they work without JS. Next/previous
      // are answered by the handlers MusicPlayerContext registers: the native
      // side only holds the current item, while the playlist with its repeat,
      // shuffle and automix logic lives in React.
    });
    isMusicPlayerInitialized = true;
    return true;
  } catch (error) {
    LOGGER.error("Music player setup failed: ", error);
    return false;
  }
}
