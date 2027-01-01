import React, {useCallback, useEffect, useRef, useState} from "react";
import {
  BackHandler,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import {Gesture} from "react-native-gesture-handler";
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import PhoneWatchView from "./PhoneWatchView";
import {
  MINI_PLAYER_RADIUS,
  getDragProgress,
  getMiniCornerPosition,
  getMiniPlayerBottom,
  getMiniPlayerSize,
  getSheetTravel,
  resolveExpandedDragRelease,
  resolveMiniDragRelease,
  showsTabBar,
  type MiniCorner,
  type MiniPlayerBounds,
} from "./miniPlayerModel";

import {setOfflineNoticeCovered} from "@/components/general/OfflineNotice";
import {
  useVideoSession,
  type PhoneVideoSession,
  type PhoneVideoTarget,
} from "@/context/VideoSessionContext";
import {shouldYieldToNavigation} from "@/context/videoSessionModel";
import {usePictureInPicture} from "@/hooks/video/usePictureInPicture";
import {navigationRef} from "@/navigation/navigationRef";
import {useAppChrome} from "@/ui/layout";
import {useAppTheme} from "@/ui/theme";

const TRANSITION_MS = 260;
const CLOSE_MS = 200;

interface FocusedRoute {
  key?: string;
  name?: string;
}

function readFocusedRoute(): FocusedRoute {
  if (!navigationRef.isReady()) {
    return {};
  }
  const state = navigationRef.getRootState();
  const route = state?.routes[state.index];
  return {key: route?.key, name: route?.name};
}

/** The mini player shows videos at this ratio, whatever their own. */
const MINI_ASPECT_RATIO = 16 / 9;

interface MeasuredHostSize {
  width: number;
  height: number;
  /** Window size at the time of the measurement. */
  windowWidth: number;
  windowHeight: number;
}

/**
 * The persistent home of the phone/tablet video player. It sits above the
 * navigator and keeps the player mounted across every tab and screen change:
 * expanded it covers the app like the old video screen did, minimized it
 * floats in a corner of the content, between the header and the tab bar (or
 * the bottom safe area on pushed screens), and can be dragged to any other.
 */
export default function PhoneWatchHost() {
  const {
    session,
    minimizable,
    minimize,
    expand,
    close,
    replace,
    tabBarHeight,
    miniCorner,
    setMiniCorner,
  } = useVideoSession();
  const {headerTotalHeight} = useAppChrome();
  const window = useWindowDimensions();
  const [measured, setMeasured] = useState<MeasuredHostSize>();
  // A measurement only counts for the window it was taken in. After a turn
  // the window size arrives first, and keeping the old size for the frames
  // until the host is measured again left the sheet in its portrait shape,
  // with the screen underneath showing beside it.
  const size =
    measured &&
    measured.windowWidth === window.width &&
    measured.windowHeight === window.height
      ? measured
      : {width: window.width, height: window.height};
  const windowRef = useRef(window);
  windowRef.current = window;
  const insets = useSafeAreaInsets();
  const [focusedRoute, setFocusedRoute] =
    useState<FocusedRoute>(readFocusedRoute);

  const presentationRef = useRef(session?.presentation);
  presentationRef.current = session?.presentation;
  const minimizableRef = useRef(minimizable);
  minimizableRef.current = minimizable;

  // A screen that comes to the front while the player is expanded would open
  // underneath it; the player makes room the way YouTube does.
  useEffect(() => {
    let previous = readFocusedRoute();
    const onStateChange = () => {
      const next = readFocusedRoute();
      setFocusedRoute(next);
      if (
        presentationRef.current === "expanded" &&
        shouldYieldToNavigation({
          previousRouteKey: previous.key,
          previousRouteName: previous.name,
          routeKey: next.key,
          routeName: next.name,
        })
      ) {
        if (minimizableRef.current) {
          minimize();
        } else {
          close();
        }
      }
      previous = next;
    };
    return navigationRef.addListener("state", onStateChange);
  }, [close, minimize]);

  const onLayout = useCallback((event: LayoutChangeEvent) => {
    const {width, height} = event.nativeEvent.layout;
    const {width: windowWidth, height: windowHeight} = windowRef.current;
    setMeasured(previous =>
      previous?.width === width &&
      previous.height === height &&
      previous.windowWidth === windowWidth &&
      previous.windowHeight === windowHeight
        ? previous
        : {width, height, windowWidth, windowHeight},
    );
  }, []);

  const bottom = getMiniPlayerBottom({
    tabBarVisible: showsTabBar(focusedRoute.name),
    tabBarHeight,
    safeAreaBottom: insets.bottom,
  });
  const bounds: MiniPlayerBounds = {
    screen: size,
    top: headerTotalHeight,
    bottom,
  };

  return (
    <View
      onLayout={onLayout}
      pointerEvents={"box-none"}
      style={StyleSheet.absoluteFill}>
      {session ? (
        <WatchSheet
          // A new session starts fresh; replacing the video keeps the sheet.
          key={session.id}
          bounds={bounds}
          corner={miniCorner}
          minimizable={minimizable}
          onClose={close}
          onCornerChange={setMiniCorner}
          onExpand={expand}
          onMinimize={minimize}
          onReplace={replace}
          session={session}
        />
      ) : null}
    </View>
  );
}

interface WatchSheetProps {
  session: PhoneVideoSession;
  bounds: MiniPlayerBounds;
  corner: MiniCorner;
  minimizable: boolean;
  onMinimize: () => void;
  onExpand: () => void;
  onClose: () => void;
  onReplace: (target: PhoneVideoTarget) => void;
  onCornerChange: (corner: MiniCorner) => void;
}

function WatchSheet({
  session,
  bounds,
  corner,
  minimizable,
  onMinimize,
  onExpand,
  onClose,
  onReplace,
  onCornerChange,
}: WatchSheetProps) {
  const {reduceMotion} = useAppTheme();
  const presentation = session.presentation;
  const expanded = presentation === "expanded";

  // The offline notice would cover the player's top controls.
  useEffect(() => {
    setOfflineNoticeCovered(expanded);
    return () => setOfflineNoticeCovered(false);
  }, [expanded]);
  // Android shrinks the whole app into the small window: the sheet fills it,
  // also when the video was playing in the mini player.
  const pictureInPicture = usePictureInPicture();
  const {width, height} = bounds.screen;
  const miniSize = getMiniPlayerSize(width, MINI_ASPECT_RATIO);
  const cornerPosition = getMiniCornerPosition(corner, bounds, miniSize);

  /** 0 expanded, 1 mini. */
  const progress = useSharedValue(expanded ? 0 : 1);
  /** Slides the whole sheet in from below when it opens. */
  const enter = useSharedValue(reduceMotion ? 0 : height);
  /** Top-left of the mini player; follows the finger while it is dragged. */
  const miniX = useSharedValue(cornerPosition.x);
  const miniY = useSharedValue(cornerPosition.y);
  const fade = useSharedValue(1);
  const dragging = useRef(false);
  // Player and finger positions on the screen where a drag started.
  const dragOrigin = useRef({x: 0, y: 0, fingerX: 0, fingerY: 0});
  const closing = useRef(false);

  const animate = useCallback(
    (value: SharedValue<number>, target: number, duration = TRANSITION_MS) => {
      value.value = reduceMotion
        ? target
        : withTiming(target, {duration, easing: Easing.out(Easing.cubic)});
    },
    [reduceMotion],
  );

  useEffect(() => {
    animate(enter, 0);
  }, [animate, enter]);

  // A new corner, or a screen with or without the tab bar, moves the resting
  // place; a finger on the player keeps it where it is until it lets go.
  useEffect(() => {
    if (dragging.current) {
      return;
    }
    animate(miniX, cornerPosition.x);
    animate(miniY, cornerPosition.y);
  }, [animate, cornerPosition.x, cornerPosition.y, miniX, miniY]);

  useEffect(() => {
    animate(progress, expanded ? 0 : 1);
    if (expanded) {
      animate(fade, 1);
    }
  }, [animate, expanded, fade, progress]);

  const travel = getSheetTravel(bounds);

  const closeAnimated = useCallback(
    (direction: "down" | "left" | "right" = "down") => {
      if (closing.current) {
        return;
      }
      closing.current = true;
      if (progress.value < 0.5) {
        // Expanded: the sheet slides back down, as it came in.
        animate(enter, height, CLOSE_MS);
      } else if (direction === "left") {
        animate(miniX, -miniSize.width, CLOSE_MS);
      } else if (direction === "right") {
        animate(miniX, width, CLOSE_MS);
      }
      animate(fade, 0, CLOSE_MS);
      setTimeout(onClose, reduceMotion ? 0 : CLOSE_MS);
    },
    [
      animate,
      enter,
      fade,
      height,
      miniSize.width,
      miniX,
      onClose,
      progress,
      reduceMotion,
      width,
    ],
  );

  // Android back: the expanded player gets out of the way first. Full screen
  // registers its own handler later, so it is left before this one runs.
  useEffect(() => {
    if (!expanded) {
      return;
    }
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (minimizable) {
        onMinimize();
      } else {
        closeAnimated();
      }
      return true;
    });
    return () => sub.remove();
  }, [closeAnimated, expanded, minimizable, onMinimize]);

  const onDragDown = useCallback(
    (translationY: number) => {
      progress.value = getDragProgress(translationY, travel);
    },
    [progress, travel],
  );

  const onDragDownEnd = useCallback(
    (translationY: number, velocityY: number) => {
      const result = resolveExpandedDragRelease(
        translationY,
        velocityY,
        travel,
      );
      animate(progress, result === "mini" ? 1 : 0);
      if (result === "mini") {
        onMinimize();
      }
    },
    [animate, onMinimize, progress, travel],
  );

  const expandFromMini = useCallback(() => {
    animate(fade, 1);
    animate(progress, 0);
    onExpand();
  }, [animate, fade, onExpand, progress]);

  // Screen coordinates: the player moves with the finger, so a translation
  // measured in its own view would drift.
  const getDragPosition = (finger: {absoluteX: number; absoluteY: number}) => {
    const origin = dragOrigin.current;
    return {
      x: origin.x + finger.absoluteX - origin.fingerX,
      y: origin.y + finger.absoluteY - origin.fingerY,
    };
  };

  const miniGesture = Gesture.Exclusive(
    Gesture.Pan()
      .runOnJS(true)
      .minDistance(8)
      // Where the finger touched down: by the time the pan activates, a fast
      // finger has already moved on.
      .onBegin(event => {
        dragOrigin.current = {
          x: miniX.value,
          y: miniY.value,
          fingerX: event.absoluteX,
          fingerY: event.absoluteY,
        };
      })
      .onStart(() => {
        dragging.current = true;
      })
      .onUpdate(event => {
        const position = getDragPosition(event);
        miniX.value = position.x;
        miniY.value = position.y;
      })
      .onEnd(event => {
        // From the event itself: the last update may not have landed yet.
        const result = resolveMiniDragRelease(
          getDragPosition(event),
          {x: event.velocityX, y: event.velocityY},
          bounds,
          miniSize,
        );
        if (result.type === "close") {
          closeAnimated(result.direction);
          return;
        }
        const target = getMiniCornerPosition(result.corner, bounds, miniSize);
        animate(miniX, target.x);
        animate(miniY, target.y);
        onCornerChange(result.corner);
      })
      .onFinalize(() => {
        dragging.current = false;
      }),
    Gesture.Tap()
      .runOnJS(true)
      .onEnd((_event, success) => {
        if (success) {
          expandFromMini();
        }
      }),
  );

  // Expanded, the sheet and its content fill the host by layout rather than
  // by the measured size. iOS starts turning the window before JS hears of
  // the new size; a fixed size kept the portrait shape for those frames and
  // the screen underneath showed beside the player.
  const sheetStyle = useAnimatedStyle(() => {
    const p = pictureInPicture ? 0 : progress.value;
    if (p === 0) {
      return {
        left: 0,
        top: 0,
        width: "100%",
        height: "100%",
        borderRadius: 0,
        opacity: fade.value,
        transform: [{translateY: enter.value}],
      };
    }
    return {
      left: p * miniX.value,
      top: p * miniY.value,
      width: interpolate(p, [0, 1], [width, miniSize.width]),
      height: interpolate(p, [0, 1], [height, miniSize.height]),
      borderRadius: p * MINI_PLAYER_RADIUS,
      opacity: fade.value,
      transform: [{translateY: enter.value}],
    };
  });
  const contentStyle = useAnimatedStyle(() =>
    pictureInPicture || progress.value === 0
      ? {width: "100%", height: "100%"}
      : {width, height},
  );

  return (
    <Animated.View
      pointerEvents={"box-none"}
      style={[styles.sheet, sheetStyle]}>
      {/*
       * The content keeps the full screen size while the sheet clips it, so
       * the feed is not laid out again on every frame of the transition.
       */}
      <Animated.View style={contentStyle}>
        <PhoneWatchView
          minimizable={minimizable}
          miniGesture={miniGesture}
          miniSize={miniSize}
          onClose={() => closeAnimated()}
          onDragDown={onDragDown}
          onDragDownEnd={onDragDownEnd}
          onExpand={expandFromMini}
          onMinimize={onMinimize}
          onReplace={onReplace}
          pictureInPicture={pictureInPicture}
          presentation={presentation}
          progress={progress}
          target={session.target}
        />
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: "absolute",
    overflow: "hidden",
  },
});
