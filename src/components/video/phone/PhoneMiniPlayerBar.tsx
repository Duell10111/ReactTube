import {MaterialIcons} from "@expo/vector-icons";
import React from "react";
import {ActivityIndicator, Pressable, StyleSheet, View} from "react-native";

import {AppText} from "@/ui/components";
import {appChromeMetrics} from "@/ui/layout/appShell";
import {useAppTheme} from "@/ui/theme";

interface PhoneMiniPlayerBarProps {
  /** Video title as delivered by YouTube; never translated. */
  title?: string;
  channelName?: string;
  paused: boolean;
  /** No video to control yet, while the details are still loading. */
  loading?: boolean;
  playLabel: string;
  pauseLabel: string;
  closeLabel: string;
  onTogglePlay: () => void;
  onClose: () => void;
}

/**
 * The text and buttons of the video mini player, beside the shrunken video.
 * Purely presentational: the watch view owns the video and the gestures.
 */
export function PhoneMiniPlayerBar({
  title,
  channelName,
  paused,
  loading,
  playLabel,
  pauseLabel,
  closeLabel,
  onTogglePlay,
  onClose,
}: PhoneMiniPlayerBarProps) {
  const {theme} = useAppTheme();

  return (
    <View
      pointerEvents={"box-none"}
      style={[styles.container, {paddingStart: theme.spacing.md}]}>
      <View pointerEvents={"none"} style={styles.text}>
        <AppText numberOfLines={1} variant={"label"}>
          {title ?? ""}
        </AppText>
        {channelName ? (
          <AppText
            color={"textSecondary"}
            numberOfLines={1}
            variant={"labelSmall"}>
            {channelName}
          </AppText>
        ) : null}
      </View>
      {loading ? (
        <View style={styles.button}>
          <ActivityIndicator color={theme.colors.textPrimary} />
        </View>
      ) : (
        <Pressable
          accessibilityLabel={paused ? playLabel : pauseLabel}
          accessibilityRole={"button"}
          onPress={onTogglePlay}
          style={styles.button}
          testID={"video-mini-player-play"}>
          <MaterialIcons
            color={theme.colors.textPrimary}
            name={paused ? "play-arrow" : "pause"}
            size={30}
          />
        </Pressable>
      )}
      <Pressable
        accessibilityLabel={closeLabel}
        accessibilityRole={"button"}
        onPress={onClose}
        style={styles.button}
        testID={"video-mini-player-close"}>
        <MaterialIcons
          color={theme.colors.textPrimary}
          name={"close"}
          size={26}
        />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
  },
  text: {
    flex: 1,
    justifyContent: "center",
  },
  button: {
    width: appChromeMetrics.minimumTouchTarget,
    height: appChromeMetrics.minimumTouchTarget,
    alignItems: "center",
    justifyContent: "center",
  },
});
