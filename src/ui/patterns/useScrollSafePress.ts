import {useCallback, useRef} from "react";
import {Platform, type GestureResponderEvent} from "react-native";

import {
  isPressFromMovedTouch,
  pressHighlightDelayMs,
  type TouchPoint,
} from "./scrollSafePressModel";

/**
 * `Pressable` props for entries of a scrolling list: a short swipe that the
 * list does not recognize as a scroll no longer opens the entry.
 */
export function useScrollSafePress(onPress: () => void) {
  const touchStart = useRef<TouchPoint | null>(null);

  // Not `onPressIn`: with a press delay, a quick tap reports it only on
  // release, with the release position.
  const onTouchStart = useCallback((event: GestureResponderEvent) => {
    const {pageX, pageY} = event.nativeEvent;
    touchStart.current = {pageX, pageY};
  }, []);

  const handlePress = useCallback(
    (event: GestureResponderEvent) => {
      if (!isPressFromMovedTouch(touchStart.current, event.nativeEvent)) {
        onPress();
      }
    },
    [onPress],
  );

  return {
    onPress: handlePress,
    onTouchStart,
    unstable_pressDelay: Platform.isTV ? undefined : pressHighlightDelayMs,
  };
}
