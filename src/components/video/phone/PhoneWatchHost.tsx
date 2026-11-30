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
  MINI_PLAYER_HEIGHT,
  getDragProgress,
  getMiniDragAxis,
  getMiniPlayerBottom,
  getSheetTravel,
  resolveExpandedDragRelease,
  resolveMiniDragRelease,
  showsTabBar,
  type MiniDragAxis,
} from "./miniPlayerModel";

import {
  VideoSessionHostScope,
  useVideoSession,
  type PhoneVideoSession,
  type PhoneVideoTarget,
} from "@/context/VideoSessionContext";
import {shouldYieldToNavigation} from "@/context/videoSessionModel";
import {navigationRef} from "@/navigation/navigationRef";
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

/**
 * The persistent home of the phone/tablet video player. It sits above the
 * navigator and keeps the player mounted across every tab and screen change:
 * expanded it covers the app like the old video screen did, minimized it
 * rests above the tab bar (or the bottom safe area on pushed screens).
 */
export default function PhoneWatchHost() {
  const {session, minimizable, minimize, expand, close, replace, tabBarHeight} =
    useVideoSession();
  const window = useWindowDimensions();
  const [size, setSize] = useState({
    width: window.width,
    height: window.height,
  });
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
    setSize(previous =>
      previous.width === width && previous.height === height
        ? previous
        : {width, height},
    );
  }, []);

  const anchorBottom = getMiniPlayerBottom({
    tabBarVisible: showsTabBar(focusedRoute.name),
    tabBarHeight,
    safeAreaBottom: insets.bottom,
  });

  return (
    <View
      onLayout={onLayout}
      pointerEvents={"box-none"}
      style={StyleSheet.absoluteFill}>
      {session ? (
        <VideoSessionHostScope>
          <WatchSheet
            // A new session starts fresh; replacing the video keeps the sheet.
            key={session.id}
            anchorBottom={anchorBottom}
            height={size.height}
            minimizable={minimizable}
            onClose={close}
            onExpand={expand}
            onMinimize={minimize}
            onReplace={replace}
            session={session}
            width={size.width}
          />
        </VideoSessionHostScope>
      ) : null}
    </View>
  );
}

interface WatchSheetProps {
  session: PhoneVideoSession;
  width: number;
  height: number;
  anchorBottom: number;
  minimizable: boolean;
  onMinimize: () => void;
  onExpand: () => void;
  onClose: () => void;
  onReplace: (target: PhoneVideoTarget) => void;
}

function WatchSheet({
  session,
  width,
  height,
  anchorBottom,
  minimizable,
  onMinimize,
  onExpand,
  onClose,
  onReplace,
}: WatchSheetProps) {
  const {reduceMotion} = useAppTheme();
  const presentation = session.presentation;
  const expanded = presentation === "expanded";

  /** 0 expanded, 1 mini. */
  const progress = useSharedValue(expanded ? 0 : 1);
  /** Slides the whole sheet in from below when it opens. */
  const enter = useSharedValue(reduceMotion ? 0 : height);
  const dragX = useSharedValue(0);
  const dragY = useSharedValue(0);
  const fade = useSharedValue(1);
  const anchor = useSharedValue(anchorBottom);
  const miniAxis = useRef<MiniDragAxis>(undefined);
  // Screen position where a mini player drag started; the sheet moves with
  // the finger, so distances are measured on the screen.
  const miniOrigin = useRef({x: 0, y: 0});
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

  useEffect(() => {
    animate(anchor, anchorBottom);
  }, [anchor, anchorBottom, animate]);

  useEffect(() => {
    animate(progress, expanded ? 0 : 1);
    if (expanded) {
      animate(dragX, 0);
      animate(dragY, 0);
      animate(fade, 1);
    }
  }, [animate, dragX, dragY, expanded, fade, progress]);

  const travel = getSheetTravel(height, anchorBottom);

  const closeAnimated = useCallback(
    (direction: "down" | "left" | "right" = "down") => {
      if (closing.current) {
        return;
      }
      closing.current = true;
      if (progress.value < 0.5) {
        // Expanded: the sheet slides back down, as it came in.
        animate(enter, height, CLOSE_MS);
      } else if (direction === "down") {
        animate(dragY, MINI_PLAYER_HEIGHT, CLOSE_MS);
      } else {
        animate(dragX, direction === "left" ? -width : width, CLOSE_MS);
      }
      animate(fade, 0, CLOSE_MS);
      setTimeout(onClose, reduceMotion ? 0 : CLOSE_MS);
    },
    [
      animate,
      dragX,
      dragY,
      enter,
      fade,
      height,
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
    animate(dragX, 0);
    animate(dragY, 0);
    animate(fade, 1);
    animate(progress, 0);
    onExpand();
  }, [animate, dragX, dragY, fade, onExpand, progress]);

  const miniGesture = Gesture.Exclusive(
    Gesture.Pan()
      .runOnJS(true)
      .minDistance(8)
      .onStart(event => {
        miniAxis.current = undefined;
        miniOrigin.current = {
          x: event.absoluteX - event.translationX,
          y: event.absoluteY - event.translationY,
        };
      })
      .onUpdate(event => {
        const dx = event.absoluteX - miniOrigin.current.x;
        const dy = event.absoluteY - miniOrigin.current.y;
        miniAxis.current ??= getMiniDragAxis(dx, dy);
        if (miniAxis.current === "horizontal") {
          dragX.value = dx;
          fade.value = 1 - Math.min(1, Math.abs(dx) / width);
        } else if (miniAxis.current === "vertical") {
          if (dy < 0) {
            // Up pulls the player open again, following the finger.
            dragY.value = 0;
            progress.value = getDragProgress(dy, travel, "mini");
          } else {
            dragY.value = dy;
            fade.value = 1 - Math.min(1, dy / (MINI_PLAYER_HEIGHT * 2));
          }
        }
      })
      .onEnd(event => {
        const dx = event.absoluteX - miniOrigin.current.x;
        const dy = event.absoluteY - miniOrigin.current.y;
        const result = resolveMiniDragRelease({
          axis: miniAxis.current,
          translationX: dx,
          translationY: dy,
          velocityX: event.velocityX,
          velocityY: event.velocityY,
        });
        if (result === "expand") {
          expandFromMini();
        } else if (result === "close") {
          closeAnimated(
            miniAxis.current === "horizontal"
              ? dx < 0
                ? "left"
                : "right"
              : "down",
          );
        } else {
          animate(dragX, 0);
          animate(dragY, 0);
          animate(fade, 1);
          animate(progress, 1);
        }
      }),
    Gesture.Tap()
      .runOnJS(true)
      .onEnd((_event, success) => {
        if (success) {
          expandFromMini();
        }
      }),
  );

  const sheetStyle = useAnimatedStyle(() => {
    const p = progress.value;
    const sheetTravel = Math.max(1, height - anchor.value - MINI_PLAYER_HEIGHT);
    return {
      top: p * sheetTravel,
      height: interpolate(p, [0, 1], [height, MINI_PLAYER_HEIGHT]),
      opacity: fade.value,
      transform: [
        {translateX: dragX.value},
        {translateY: enter.value + dragY.value},
      ],
    };
  });

  return (
    <Animated.View
      pointerEvents={"box-none"}
      style={[styles.sheet, sheetStyle]}>
      {/*
       * The content keeps the full screen height while the sheet clips it, so
       * the feed is not laid out again on every frame of the transition.
       */}
      <View style={{width, height}}>
        <PhoneWatchView
          minimizable={minimizable}
          miniGesture={miniGesture}
          onClose={() => closeAnimated()}
          onDragDown={onDragDown}
          onDragDownEnd={onDragDownEnd}
          onExpand={expandFromMini}
          onMinimize={onMinimize}
          onReplace={onReplace}
          presentation={presentation}
          progress={progress}
          target={session.target}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    position: "absolute",
    left: 0,
    right: 0,
    overflow: "hidden",
  },
});
