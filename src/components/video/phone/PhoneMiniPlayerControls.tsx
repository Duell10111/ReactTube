import {MaterialIcons} from "@expo/vector-icons";
import React from "react";
import {ActivityIndicator, Pressable, StyleSheet, View} from "react-native";

import {appChromeMetrics} from "@/ui/layout/appShell";

interface PhoneMiniPlayerControlsProps {
  paused: boolean;
  /** No video to control yet, while the details are still loading. */
  loading?: boolean;
  playLabel: string;
  pauseLabel: string;
  closeLabel: string;
  onTogglePlay: () => void;
  onClose: () => void;
}

const ICON_COLOR = "#fff";
/** Keeps the white icons readable on bright video frames. */
const BUTTON_BACKDROP = "rgba(0, 0, 0, 0.45)";
const BUTTON_SIZE = 36;

/**
 * Play/pause and close, drawn on top of the floating mini player's video.
 * Purely presentational: the watch view owns the video and the gestures, and
 * every touch outside the two buttons falls through to the drag surface.
 */
export function PhoneMiniPlayerControls({
  paused,
  loading,
  playLabel,
  pauseLabel,
  closeLabel,
  onTogglePlay,
  onClose,
}: PhoneMiniPlayerControlsProps) {
  return (
    <View pointerEvents={"box-none"} style={styles.container}>
      {loading ? (
        <View style={styles.hitArea}>
          <View style={styles.backdrop}>
            <ActivityIndicator color={ICON_COLOR} size={"small"} />
          </View>
        </View>
      ) : (
        <Pressable
          accessibilityLabel={paused ? playLabel : pauseLabel}
          accessibilityRole={"button"}
          onPress={onTogglePlay}
          style={styles.hitArea}
          testID={"video-mini-player-play"}>
          <View style={styles.backdrop}>
            <MaterialIcons
              color={ICON_COLOR}
              name={paused ? "play-arrow" : "pause"}
              size={26}
            />
          </View>
        </Pressable>
      )}
      <Pressable
        accessibilityLabel={closeLabel}
        accessibilityRole={"button"}
        onPress={onClose}
        style={styles.hitArea}
        testID={"video-mini-player-close"}>
        <View style={styles.backdrop}>
          <MaterialIcons color={ICON_COLOR} name={"close"} size={24} />
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFill,
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  hitArea: {
    width: appChromeMetrics.minimumTouchTarget,
    height: appChromeMetrics.minimumTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
  backdrop: {
    width: BUTTON_SIZE,
    height: BUTTON_SIZE,
    borderRadius: BUTTON_SIZE / 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: BUTTON_BACKDROP,
  },
});
