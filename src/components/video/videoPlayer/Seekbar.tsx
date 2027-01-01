import {Dispatch, Ref, SetStateAction, useState} from "react";
import {
  PanResponderInstance,
  Pressable,
  StyleSheet,
  View,
  type PressableInstance,
} from "react-native";

import SegmentMarks from "@/components/video/SegmentMarks";
import {useAppTheme} from "@/ui/theme";
import type {SegmentMark} from "@/utils/sponsorBlockModel";

interface SeekbarProps {
  seekerFillWidth: number;
  seekerPosition: number;
  seekColor: string;
  seekerPanHandlers: PanResponderInstance;
  setSeekerWidth: Dispatch<SetStateAction<number>>;
  onFocus?: () => void;
  onBlur?: () => void;
  /** Select on the focused handle; the TV overlay toggles playback with it. */
  onPress?: () => void;
  /** The focusable handle, so the overlay can move focus back onto it. */
  handleRef?: Ref<PressableInstance>;
  /** SponsorBlock segments of the video. */
  marks: SegmentMark[];
}

const handleSize = 32;

/**
 * Playback progress. The fill is the media progress colour every surface uses
 * for watch progress, so the bar in the player and the bar on a card mean the
 * same thing.
 */
export default function Seekbar({
  seekColor,
  seekerFillWidth,
  seekerPosition,
  seekerPanHandlers,
  setSeekerWidth,
  onFocus,
  onBlur,
  onPress,
  handleRef,
  marks,
}: SeekbarProps) {
  const {theme, reduceMotion} = useAppTheme();
  const [focused, setFocused] = useState(false);
  const fillColor = seekColor || theme.colors.mediaProgress;

  return (
    <View
      collapsable={false}
      style={[styles.container, {marginHorizontal: theme.spacing.xl}]}
      {...seekerPanHandlers}>
      <View
        onLayout={event => setSeekerWidth(event.nativeEvent.layout.width)}
        pointerEvents={"none"}
        style={[styles.track, {backgroundColor: theme.colors.divider}]}>
        <View
          pointerEvents={"none"}
          style={[
            styles.fill,
            {width: seekerFillWidth, backgroundColor: fillColor},
          ]}
        />
        <SegmentMarks marks={marks} />
      </View>
      <View
        pointerEvents={"none"}
        style={[styles.handle, {left: seekerPosition}]}>
        <Pressable
          ref={handleRef}
          onPress={onPress}
          onBlur={() => {
            setFocused(false);
            onBlur?.();
          }}
          onFocus={() => {
            setFocused(true);
            onFocus?.();
          }}>
          <View
            pointerEvents={"none"}
            style={[
              styles.circle,
              {
                backgroundColor: fillColor,
                borderColor: focused
                  ? theme.colors.focus
                  : theme.colors.focusResting,
              },
              focused && !reduceMotion && styles.circleFocused,
            ]}
          />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: "stretch",
    height: 28,
  },
  track: {
    height: 5,
    position: "relative",
    top: 14,
    width: "100%",
  },
  fill: {
    height: 5,
    width: "100%",
  },
  handle: {
    position: "absolute",
    marginLeft: -7,
    height: handleSize,
    width: handleSize,
  },
  circle: {
    borderRadius: 12,
    borderWidth: 3,
    position: "relative",
    top: 6,
    left: -5,
    height: 20,
    width: 20,
  },
  circleFocused: {
    transform: [{scale: 1.3}],
  },
});
