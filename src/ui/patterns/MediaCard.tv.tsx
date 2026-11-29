import {useNavigation} from "@react-navigation/native";
import React, {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {
  Animated,
  Pressable,
  StyleSheet,
  View,
  type DimensionValue,
  type PressableInstance,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import {MediaCardThumbnail} from "./MediaCardThumbnail";
import {createMediaCardViewModel} from "./mediaCardModel";
import {useMediaCardPress} from "./useMediaCardPress";

import {useShelfVideoSelector} from "@/context/ShelfVideoSelector";
import type {ElementData} from "@/extraction/Types";
import {useTranslation} from "@/localization";
import {AppText} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {useTVRemoteEvent} from "@/ui/tv";

export interface MediaCardProps {
  element: ElementData;
  width?: DimensionValue;
  onPress?: () => void;
  onLongPress?: () => void;
  onOverflow?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /**
   * Marks the entry that is playing in the list the card sits in, with an
   * accent badge carrying `selectedLabel` on the thumbnail.
   */
  selected?: boolean;
  selectedLabel?: string;
  /** Reports focus on TV, where a row keeps its playing entry in view. */
  onFocusChange?: (focused: boolean) => void;
  /** The pressable itself, e.g. as a TV focus guide destination. */
  focusRef?: React.Ref<PressableInstance>;
  /**
   * Crops the thumbnail to this aspect ratio instead of the shape's own, e.g.
   * a short cropped to the shape of the video cards around it on TV.
   */
  thumbnailAspectRatio?: number;
}

/** Long enough for a modal's dismissal animation to finish. */
const focusRestoreDelay = 400;

/**
 * TV media card. Selection and focus are rendered as an outline plus a scale
 * transform, so a focused card never moves its neighbors.
 *
 * The growth happens inside the frame the feed assigns to the card: the card
 * is inset by exactly the amount it grows by, so the focused card fills its
 * frame instead of spilling out of it. Spilling out was invisible in a grid
 * row but clipped in a shelf, whose horizontal list cuts everything outside
 * its own bounds — the top and bottom of the focus outline went missing.
 */
function MediaCardTV({
  element,
  width,
  onPress,
  onLongPress,
  style,
  testID,
  selected = false,
  selectedLabel,
  onFocusChange,
  focusRef,
  thumbnailAspectRatio,
}: MediaCardProps) {
  const {theme, reduceMotion} = useAppTheme();
  const {t} = useTranslation();
  const {setSelectedVideo, onElementFocused} = useShelfVideoSelector();
  const defaultPress = useMediaCardPress(element);
  const [focused, setFocused] = useState(false);
  const [cardHeight, setCardHeight] = useState(0);
  const scale = useRef(new Animated.Value(1)).current;
  const model = useMemo(
    () =>
      createMediaCardViewModel(element, {translate: t, thumbnailAspectRatio}),
    [element, t, thumbnailAspectRatio],
  );

  // Two title lines plus one metadata line, reserved whether the entry fills
  // them or not. Without the reservation a one-line title makes the card, and
  // with it the focus outline, visibly shorter than its neighbors in the same
  // row — which reads as the outline changing size while focus moves.
  const textBlockHeight =
    theme.typography.titleSmall.lineHeight * 2 +
    theme.typography.bodySmall.lineHeight;

  /** Reserved in every state so focus never changes the card geometry. */
  const focusBorderWidth = theme.controls.focusBorderWidth;
  const growth = theme.motion.tvFocusScale - 1;
  // The horizontal inset comes from the assigned width and the vertical one
  // from the measured card, because vertical padding cannot change how the
  // card's own text wraps. Neither feeds back into the layout it is read from.
  const insetX =
    typeof width === "number" ? Math.ceil((width * growth) / 2) : 0;
  const insetY = Math.ceil((cardHeight * growth) / 2);

  const navigation = useNavigation();
  const pressableRef = useRef<PressableInstance>(null);
  const restoreFocus = useRef(false);
  const setPressableRef = useCallback(
    (instance: PressableInstance | null) => {
      pressableRef.current = instance;
      if (typeof focusRef === "function") {
        focusRef(instance);
      } else if (focusRef) {
        (focusRef as React.RefObject<PressableInstance | null>).current =
          instance;
      }
    },
    [focusRef],
  );

  // Android TV does not hand focus back to the card once the menu it opened
  // closes, which left the remote with nothing to move. tvOS does, but only
  // when that same modal dismisses: once the menu has been replaced by the
  // playlist picker, focus fell back to the navigation rail. The focus event
  // arrives while the modal is still on screen and owns focus, so the request
  // waits for its dismissal animation.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = navigation.addListener("focus", () => {
      if (restoreFocus.current) {
        restoreFocus.current = false;
        timer = setTimeout(
          () => pressableRef.current?.requestTVFocus(),
          focusRestoreDelay,
        );
      }
    });
    return () => {
      unsubscribe();
      clearTimeout(timer);
    };
  }, [navigation]);

  const openMenu = () => {
    restoreFocus.current = true;
    if (onLongPress) {
      onLongPress();
    } else {
      setSelectedVideo(element);
    }
  };

  // The remote reports a long select as a TV event, not as a press gesture.
  // Only the focused card listens: a feed keeps dozens of cards mounted, and
  // every one of them subscribing meant every key press walked all of them.
  useTVRemoteEvent(event => {
    if (event.eventType === "longSelect") {
      openMenu();
    }
  }, focused);

  const animateTo = (value: number) => {
    if (reduceMotion) {
      scale.setValue(1);
      return;
    }

    Animated.timing(scale, {
      toValue: value,
      duration: theme.motion.duration.standard,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      accessibilityHint={model.accessibilityHint}
      accessibilityLabel={
        selected && selectedLabel
          ? `${selectedLabel}. ${model.accessibilityLabel}`
          : model.accessibilityLabel
      }
      accessibilityRole={"button"}
      accessibilityState={selected ? {selected} : undefined}
      onBlur={() => {
        setFocused(false);
        onFocusChange?.(false);
        animateTo(1);
      }}
      onFocus={() => {
        setFocused(true);
        onFocusChange?.(true);
        animateTo(theme.motion.tvFocusScale);
        onElementFocused?.();
      }}
      onLongPress={openMenu}
      onPress={onPress ?? defaultPress}
      ref={setPressableRef}
      style={[
        styles.container,
        {width, paddingHorizontal: insetX, paddingVertical: insetY},
        style,
      ]}
      testID={testID ?? "media-card"}>
      <Animated.View
        onLayout={event => {
          const {height} = event.nativeEvent.layout;

          setCardHeight(previous => (previous === height ? previous : height));
        }}
        style={[
          styles.card,
          {
            gap: theme.spacing.sm,
            padding: theme.spacing.sm,
            borderRadius: theme.radii.panel,
            borderWidth: focusBorderWidth,
            borderColor: focused
              ? theme.colors.focus
              : theme.colors.focusResting,
            // The playing entry stays raised while the remote is elsewhere;
            // focus raises it further, so both states remain distinguishable.
            backgroundColor: focused
              ? selected
                ? theme.colors.surfacePressed
                : theme.colors.surfaceRaised
              : selected
                ? theme.colors.surfaceRaised
                : "transparent",
            transform: [{scale}],
          },
        ]}>
        <MediaCardThumbnail
          highlightLabel={selected ? selectedLabel : undefined}
          model={model}
          scale={"tv"}
          targetWidth={typeof width === "number" ? width : undefined}
        />
        <View style={[styles.metadata, {minHeight: textBlockHeight}]}>
          <AppText numberOfLines={2} variant={"titleSmall"}>
            {model.title}
          </AppText>
          <AppText
            color={"textSecondary"}
            numberOfLines={1}
            variant={"bodySmall"}>
            {model.metadataLine}
          </AppText>
        </View>
      </Animated.View>
    </Pressable>
  );
}

/**
 * A feed row re-renders whenever the feed does, and a TV feed re-renders on
 * every focus move. Memoizing the card keeps that to the two cards whose focus
 * actually changed instead of the whole visible grid.
 */
export const MediaCard = React.memo(MediaCardTV);

MediaCard.displayName = "MediaCard";

const styles = StyleSheet.create({
  container: {
    flexShrink: 1,
  },
  card: {
    flexShrink: 1,
  },
  metadata: {
    width: "100%",
  },
});
