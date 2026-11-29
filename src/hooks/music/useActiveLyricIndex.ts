import {useMemo, useState} from "react";
import {runOnJS, useAnimatedReaction} from "react-native-reanimated";

import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import {type MusicLyrics, findActiveLyricIndex} from "@/utils/music/Lyrics";

/**
 * Index of the synced lyric line at the current playback position, or -1.
 * The position is a shared value updated several times per second, so the
 * lookup runs on the UI thread and React only re-renders when the line changes.
 */
export default function useActiveLyricIndex(lyrics: MusicLyrics | undefined) {
  const {currentTime} = useMusikPlayerContext();
  const startTimesMs = useMemo(
    () =>
      lyrics?.synced ? lyrics.lines.map(line => line.startMs ?? 0) : undefined,
    [lyrics],
  );
  const [activeIndex, setActiveIndex] = useState(-1);

  useAnimatedReaction(
    () =>
      startTimesMs
        ? findActiveLyricIndex(startTimesMs, currentTime.value * 1000)
        : -1,
    (index, previous) => {
      if (index !== previous) {
        runOnJS(setActiveIndex)(index);
      }
    },
    [startTimesMs, currentTime],
  );

  return activeIndex;
}
