import React from "react";
import {StyleProp, StyleSheet, View, ViewStyle} from "react-native";

import {getNativeAirPlayButton} from "../../../modules/airplay-route";

import {airPlaySupported} from "@/hooks/airplay/useAirPlayRoute";

interface AirPlayButtonProps {
  /** Icon color while nothing plays on an AirPlay device. */
  color: string;
  /** Icon color while an AirPlay route is active; the system blue otherwise. */
  activeColor?: string;
  /** Video players list Apple TVs and AirPlay TVs first. */
  video?: boolean;
  size?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * The system AirPlay button. Tapping it opens the system route picker; the
 * system also supplies its localized accessibility label. Renders nothing
 * where AirPlay is not available (Android, TV, builds without the module).
 */
export function AirPlayButton({
  color,
  activeColor,
  video = false,
  size = 40,
  style,
  testID,
}: AirPlayButtonProps) {
  const NativeButton = airPlaySupported ? getNativeAirPlayButton() : undefined;
  if (!NativeButton) {
    return null;
  }
  return (
    <View style={[{width: size, height: size}, styles.container, style]}>
      <NativeButton
        activeTintColor={activeColor}
        prioritizesVideoDevices={video}
        style={StyleSheet.absoluteFill}
        testID={testID}
        tintColor={color}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
  },
});
