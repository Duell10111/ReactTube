import {MaterialIcons} from "@expo/vector-icons";
import React, {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {
  type AccessibilityActionEvent,
  type FlatList,
  type ListRenderItem,
  StyleSheet,
  View,
} from "react-native";
import {Gesture, GestureDetector} from "react-native-gesture-handler";
import Animated, {
  type SharedValue,
  scrollTo,
  useAnimatedRef,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import {
  ITEM_HEIGHT,
  MusicPlayerPlaylistListItem,
} from "./MusicPlayerPlaylistListItem";
import {MusicQueueItemMenu} from "./MusicQueueItemMenu";

import {MusicPlayerPlaylistAutomixList} from "@/components/music/player/MusicPlayerPlaylistAutomixList";
import {useMusikPlayerContext} from "@/context/MusicPlayerContext";
import {YTPlaylistPanelItem} from "@/extraction/Types";
import {useTranslation} from "@/localization";
import {useAppTheme} from "@/ui/theme";
import {
  getDragOverlayTop,
  getQueueDropIndex,
} from "@/utils/music/PlaylistPlayback";

/** Distance from the list edge in which a dragged row scrolls the list. */
const AUTOSCROLL_EDGE = 72;
/** Points the list scrolls per frame while a row is held at its edge. */
const AUTOSCROLL_STEP = 8;
const SHIFT_DURATION_MS = 150;

interface QueueRowProps {
  item: YTPlaylistPanelItem;
  index: number;
  count: number;
  current: boolean;
  /** Index of the dragged row, -1 while nothing is dragged. */
  dragFrom: SharedValue<number>;
  /** Index the dragged row would land on, -1 while nothing is dragged. */
  dropIndex: SharedValue<number>;
  onPress: () => void;
  onDragStart: (index: number) => void;
  onDragUpdate: (translationY: number) => void;
  onDragEnd: (moved: boolean) => void;
  onMove: (fromIndex: number, toIndex: number) => void;
  onPlayNext: () => void;
  onRemove: () => void;
}

function QueueRow({
  item,
  index,
  count,
  current,
  dragFrom,
  dropIndex,
  onPress,
  onDragStart,
  onDragUpdate,
  onDragEnd,
  onMove,
  onPlayNext,
  onRemove,
}: QueueRowProps) {
  const {t} = useTranslation();
  const {theme} = useAppTheme();

  // Only the handle starts a drag, so a swipe on the row still scrolls.
  const gesture = Gesture.Pan()
    .runOnJS(true)
    .minDistance(0)
    .onStart(() => onDragStart(index))
    .onUpdate(event => onDragUpdate(event.translationY))
    // Also runs for a touch that never became a drag; that resets nothing.
    .onFinalize((event, success) => {
      if (success) {
        // The last update may lag behind where the finger let go.
        onDragUpdate(event.translationY);
      }
      onDragEnd(success);
    });

  const rowStyle = useAnimatedStyle(() => {
    const from = dragFrom.value;
    const to = dropIndex.value;
    if (from < 0) {
      return {opacity: 1, transform: [{translateY: 0}]};
    }
    if (index === from) {
      // The floating copy above the list stands in for this row.
      return {opacity: 0, transform: [{translateY: 0}]};
    }
    let shift = 0;
    if (from < index && index <= to) {
      shift = -ITEM_HEIGHT;
    } else if (to <= index && index < from) {
      shift = ITEM_HEIGHT;
    }
    return {
      opacity: 1,
      transform: [
        {translateY: withTiming(shift, {duration: SHIFT_DURATION_MS})},
      ],
    };
  });

  const accessibilityActions = [
    ...(index > 0 ? [{name: "moveUp", label: t("music.queue.moveUp")}] : []),
    ...(index < count - 1
      ? [{name: "moveDown", label: t("music.queue.moveDown")}]
      : []),
    ...(current
      ? []
      : [
          {name: "playNext", label: t("music.playNext")},
          {name: "remove", label: t("music.queue.remove")},
        ]),
  ];

  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    switch (event.nativeEvent.actionName) {
      case "moveUp":
        onMove(index, index - 1);
        break;
      case "moveDown":
        onMove(index, index + 1);
        break;
      case "playNext":
        onPlayNext();
        break;
      case "remove":
        onRemove();
        break;
    }
  };

  return (
    <Animated.View style={rowStyle}>
      <MusicPlayerPlaylistListItem
        accessibilityActions={accessibilityActions}
        currentItem={current}
        data={item}
        onAccessibilityAction={onAccessibilityAction}
        onPress={onPress}
        trailing={
          <View style={styles.trailing}>
            <MusicQueueItemMenu
              onPlayNext={current ? undefined : onPlayNext}
              onRemove={current ? undefined : onRemove}
            />
            <GestureDetector gesture={gesture}>
              <View
                // The row's screen reader actions replace the drag.
                accessibilityElementsHidden
                hitSlop={8}
                importantForAccessibility={"no-hide-descendants"}
                style={styles.handle}>
                <MaterialIcons
                  color={theme.colors.textSecondary}
                  name={"drag-handle"}
                  size={24}
                />
              </View>
            </GestureDetector>
          </View>
        }
      />
    </Animated.View>
  );
}

export function MusicPlayerPlaylistList() {
  const {
    currentItem,
    playlist,
    setCurrentItem,
    fetchMorePlaylistData,
    addAsNextItem,
    moveQueueItem,
    removeQueueItem,
  } = useMusikPlayerContext();
  const {theme} = useAppTheme();
  const items = useMemo(() => playlist?.items ?? [], [playlist?.items]);

  const listRef = useAnimatedRef<FlatList<YTPlaylistPanelItem>>();
  const scrollY = useSharedValue(0);
  const viewportHeight = useSharedValue(0);
  const itemCount = useSharedValue(items.length);
  const dragFrom = useSharedValue(-1);
  const dragY = useSharedValue(0);
  const dragStartScroll = useSharedValue(0);
  const [dragged, setDragged] = useState<YTPlaylistPanelItem>();
  /** A drop waits for the reordered queue before the rows snap back. */
  const awaitingReorder = useRef(false);

  useEffect(() => {
    itemCount.value = items.length;
    if (awaitingReorder.current) {
      awaitingReorder.current = false;
      dragFrom.value = -1;
      dragY.value = 0;
    }
  }, [dragFrom, dragY, itemCount, items]);

  // Flat worklets: a shared value read inside a nested worklet call is not
  // tracked as an input, and the rows would not move aside while dragging.
  const overlayTop = useDerivedValue(() =>
    getDragOverlayTop(
      dragFrom.value,
      dragStartScroll.value,
      dragY.value,
      viewportHeight.value,
      ITEM_HEIGHT,
    ),
  );
  const dropIndex = useDerivedValue(() =>
    dragFrom.value < 0
      ? -1
      : getQueueDropIndex(
          overlayTop.value + scrollY.value + ITEM_HEIGHT / 2,
          ITEM_HEIGHT,
          itemCount.value,
        ),
  );

  /** The drop target from the latest values, read on the JS thread. */
  const getDropIndex = useCallback(() => {
    const top = getDragOverlayTop(
      dragFrom.value,
      dragStartScroll.value,
      dragY.value,
      viewportHeight.value,
      ITEM_HEIGHT,
    );
    return getQueueDropIndex(
      top + scrollY.value + ITEM_HEIGHT / 2,
      ITEM_HEIGHT,
      itemCount.value,
    );
  }, [dragFrom, dragStartScroll, dragY, itemCount, scrollY, viewportHeight]);

  const onScroll = useAnimatedScrollHandler(event => {
    scrollY.value = event.contentOffset.y;
  });

  // Holding a row near the top or bottom edge scrolls the list, so an entry
  // can be moved further than the visible part of the queue.
  const autoscroll = useFrameCallback(() => {
    if (dragFrom.value < 0) {
      return;
    }
    const maxScroll = Math.max(
      itemCount.value * ITEM_HEIGHT - viewportHeight.value,
      0,
    );
    let target = scrollY.value;
    if (overlayTop.value < AUTOSCROLL_EDGE) {
      target -= AUTOSCROLL_STEP;
    } else if (
      overlayTop.value + ITEM_HEIGHT >
      viewportHeight.value - AUTOSCROLL_EDGE
    ) {
      target += AUTOSCROLL_STEP;
    }
    target = Math.min(Math.max(target, 0), maxScroll);
    if (target !== scrollY.value) {
      // Updated right away: the scroll event arrives a frame later.
      scrollY.value = target;
      scrollTo(listRef, 0, target, false);
    }
  }, false);

  const onDragStart = useCallback(
    (index: number) => {
      awaitingReorder.current = false;
      dragStartScroll.value = scrollY.value;
      dragY.value = 0;
      dragFrom.value = index;
      setDragged(items[index]);
      autoscroll.setActive(true);
    },
    [autoscroll, dragFrom, dragStartScroll, dragY, items, scrollY],
  );

  const onDragUpdate = useCallback(
    (translationY: number) => {
      dragY.value = translationY;
    },
    [dragY],
  );

  const onDragEnd = useCallback(
    (dropped: boolean) => {
      autoscroll.setActive(false);
      setDragged(undefined);
      const from = dragFrom.value;
      // Computed here: the derived value follows on the UI thread and may
      // still miss the last pan update.
      const to = getDropIndex();
      if (dropped && from >= 0 && to >= 0 && from !== to) {
        awaitingReorder.current = true;
        moveQueueItem(from, to);
        return;
      }
      dragFrom.value = -1;
      dragY.value = 0;
    },
    [autoscroll, dragFrom, dragY, getDropIndex, moveQueueItem],
  );

  const selectedItem = useMemo(
    () => items.findIndex(item => item.id === currentItem?.id),
    [currentItem?.id, items],
  );

  const renderItem = useCallback<ListRenderItem<YTPlaylistPanelItem>>(
    ({item, index}) => (
      <QueueRow
        count={items.length}
        current={selectedItem === index}
        dragFrom={dragFrom}
        dropIndex={dropIndex}
        index={index}
        item={item}
        onDragEnd={onDragEnd}
        onDragStart={onDragStart}
        onDragUpdate={onDragUpdate}
        onMove={moveQueueItem}
        onPlayNext={() => addAsNextItem(item)}
        onPress={() => setCurrentItem(item, false)}
        onRemove={() => removeQueueItem(item.id)}
      />
    ),
    [
      addAsNextItem,
      dragFrom,
      dropIndex,
      items.length,
      moveQueueItem,
      onDragEnd,
      onDragStart,
      onDragUpdate,
      removeQueueItem,
      selectedItem,
      setCurrentItem,
    ],
  );

  const overlayStyle = useAnimatedStyle(() => ({
    transform: [{translateY: overlayTop.value}],
  }));

  return (
    <View
      onLayout={event => {
        viewportHeight.value = event.nativeEvent.layout.height;
      }}
      style={styles.container}>
      <Animated.FlatList
        ref={listRef}
        // Select current playing item automatically
        initialScrollIndex={selectedItem >= 0 ? selectedItem : undefined}
        onScrollToIndexFailed={({index}) => {
          console.warn(`PlaylistPanel: Error scrolling to index: ${index}`);
        }}
        getItemLayout={(_data, index) => ({
          length: ITEM_HEIGHT,
          offset: ITEM_HEIGHT * index,
          index,
        })}
        data={items}
        keyExtractor={item => item.id}
        renderItem={renderItem}
        onEndReached={fetchMorePlaylistData}
        onScroll={onScroll}
        // Android would detach the dragged row once autoscroll moves it out of
        // view, which cancels the drag.
        removeClippedSubviews={false}
        scrollEnabled={!dragged}
        scrollEventThrottle={16}
        ListFooterComponent={MusicPlayerPlaylistAutomixList}
      />
      {dragged ? (
        <Animated.View
          pointerEvents={"none"}
          style={[
            styles.overlay,
            {
              backgroundColor: theme.colors.surface,
              borderRadius: theme.radii.control,
            },
            overlayStyle,
          ]}>
          <MusicPlayerPlaylistListItem
            currentItem={dragged.id === currentItem?.id}
            data={dragged}
            trailing={
              <View style={styles.handle}>
                <MaterialIcons
                  color={theme.colors.textPrimary}
                  name={"drag-handle"}
                  size={24}
                />
              </View>
            }
          />
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  trailing: {
    alignItems: "center",
    flexDirection: "row",
  },
  handle: {
    alignItems: "center",
    height: 44,
    justifyContent: "center",
    width: 36,
  },
  overlay: {
    elevation: 8,
    left: 0,
    position: "absolute",
    right: 0,
    shadowColor: "#000",
    shadowOffset: {width: 0, height: 4},
    shadowOpacity: 0.3,
    shadowRadius: 8,
    top: 0,
  },
});
