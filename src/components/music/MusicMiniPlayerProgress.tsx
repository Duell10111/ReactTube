import React from "react";
import {StyleSheet, View} from "react-native";
import Animated, {useAnimatedStyle} from "react-native-reanimated";

import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import {useAppTheme} from "@/ui/theme";
import {playbackFraction} from "@/utils/music/PlaybackProgress";

const BAR_HEIGHT = 2;

/**
 * Thin playback bar along the bottom edge of the mini player: the played part
 * in the media progress color over the part that is already loaded.
 *
 * Widths come straight from the player's shared values, so the 4 Hz progress
 * updates never re-render the mini player. Decorative for assistive tech; the
 * full player exposes the position through its slider.
 */
export function MusicMiniPlayerProgress() {
  const {currentTime, duration, bufferedTime} = useMusikPlayerContext();
  const {theme} = useAppTheme();

  const playedStyle = useAnimatedStyle(() => ({
    width: `${playbackFraction(currentTime.value, duration.value) * 100}%`,
  }));
  const bufferedStyle = useAnimatedStyle(() => ({
    // Never draw the loaded part behind the playhead shorter than the played part.
    width: `${
      playbackFraction(
        Math.max(bufferedTime.value, currentTime.value),
        duration.value,
      ) * 100
    }%`,
  }));

  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility={"no-hide-descendants"}
      pointerEvents={"none"}
      style={[styles.track, {backgroundColor: theme.colors.divider}]}
      testID={"music-mini-player-progress"}>
      <Animated.View
        style={[
          styles.fill,
          {backgroundColor: theme.colors.textDisabled},
          bufferedStyle,
        ]}
      />
      <Animated.View
        style={[
          styles.fill,
          {backgroundColor: theme.colors.mediaProgress},
          playedStyle,
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: BAR_HEIGHT,
  },
  fill: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
  },
});
