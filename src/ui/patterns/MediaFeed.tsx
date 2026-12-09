import React, {useCallback, useMemo} from "react";
import {
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  View,
  type ListRenderItem,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";

import {
  FeedCardRow,
  FeedFooterLoader,
  FeedSectionHeader,
  FeedSkeleton,
} from "./FeedRows";
import {MediaListRow} from "./MediaListRow";
import {Shelf} from "./Shelf";
import {
  buildFeedRows,
  isReelGrid,
  type FeedEdgeInsets,
  type FeedItem,
  type FeedRow,
  type ShelfPresentation,
} from "./feedLayout";
import {useFeedGeometry} from "./useFeedGeometry";
import {useFeedPagination} from "./useFeedPagination";

import {useNetworkStatus} from "@/context/NetworkContext";
import ShelfVideoSelectorProvider from "@/context/ShelfVideoSelector";
import type {HorizontalData} from "@/extraction/ShelfExtraction";
import {useTranslation} from "@/localization";
import {AppButton, EmptyState, ErrorState} from "@/ui/components";
import {useAppTheme} from "@/ui/theme";
import {TVFocusRegion} from "@/ui/tv";

export interface MediaFeedProps {
  items: FeedItem[];
  /** True while the first page is loading, which renders card skeletons. */
  loading?: boolean;
  /** Rendered as a retryable error state as long as the feed has no content. */
  error?: unknown;
  onRetry?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  onEndReached?: () => void | Promise<unknown>;
  onElementFocused?: () => void;
  onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  ListHeaderComponent?: React.ReactElement | null;
  emptyTitle?: string;
  emptyMessage?: string;
  emptyActionLabel?: string;
  onEmptyAction?: () => void;
  testID?: string;
  /**
   * Lays the feed out as a grid of shorts before the first page arrives, so
   * the loading skeleton already has the shape of the cards that replace it.
   */
  reelGrid?: boolean;
  /** Full-screen TV routes supply overscan insets without the navigation rail. */
  contentInsets?: FeedEdgeInsets;
  /**
   * Overrides how the layout presents shelves. An overview such as the library
   * keeps its shelves horizontal on touch too, so every section stays visible
   * instead of one flattened section filling several screens.
   */
  shelfPresentation?: ShelfPresentation;
  /** The "see all" action of a shelf, or undefined when it has none. */
  getShelfSeeAll?: (shelf: HorizontalData) => (() => void) | undefined;
  /**
   * Renders entries as list rows wherever the grid has a single column. A
   * list read top to bottom, such as a playlist, then shows several entries
   * per screen instead of one full-width card; wider grids keep their cards.
   */
  listRows?: boolean;
}

/**
 * The feed every migrated surface uses. It owns the responsive column count and
 * the loading, empty, error, refresh, and pagination states, so a screen only
 * supplies data and the actions behind those states.
 */
export function MediaFeed({
  items,
  loading = false,
  error,
  onRetry,
  onRefresh,
  refreshing = false,
  onEndReached,
  onElementFocused,
  onScroll,
  ListHeaderComponent,
  emptyTitle,
  emptyMessage,
  emptyActionLabel,
  onEmptyAction,
  testID,
  contentInsets,
  reelGrid: expectReelGrid = false,
  shelfPresentation,
  getShelfSeeAll,
  listRows = false,
}: MediaFeedProps) {
  const {theme} = useAppTheme();
  const {offline} = useNetworkStatus();
  const {t} = useTranslation();
  // The scroll container keeps only the vertical padding. The horizontal part
  // belongs to the rows, so a shelf can run to the screen edge instead of
  // ending at the margin with a dead band beside it — except for the leading
  // margin on TV, which stays outside the focus region so that a Left press
  // out of the feed reaches the navigation rail.
  const reelGrid = useMemo(
    () => (items.length === 0 ? expectReelGrid : isReelGrid(items)),
    [expectReelGrid, items],
  );
  const {
    metrics,
    cardWidth,
    contentPadding,
    rowPadding,
    leadingInset,
    performance,
    onLayout,
  } = useFeedGeometry(contentInsets, reelGrid);
  const {loadingMore, handleEndReached} = useFeedPagination(
    onEndReached,
    items.length > 0,
  );

  const presentation = shelfPresentation ?? metrics.shelfPresentation;
  const rows = useMemo(
    () => buildFeedRows(items, metrics.columns, presentation),
    [items, metrics.columns, presentation],
  );

  const renderItem = useCallback<ListRenderItem<FeedRow>>(
    ({item}) => {
      switch (item.type) {
        case "shelf":
          return (
            <Shelf
              metrics={metrics}
              onSeeAll={getShelfSeeAll?.(item.shelf)}
              padding={rowPadding}
              shelf={item.shelf}
            />
          );
        case "header":
          return <FeedSectionHeader padding={rowPadding} title={item.title} />;
        case "cards":
          if (listRows && metrics.columns === 1) {
            return (
              <View style={rowPadding}>
                {item.items.map((element, index) => (
                  <MediaListRow
                    element={element}
                    key={`${element.id}-${index}`}
                    width={cardWidth}
                  />
                ))}
              </View>
            );
          }
          return (
            <FeedCardRow
              cardWidth={cardWidth}
              metrics={metrics}
              padding={rowPadding}
              reelGrid={reelGrid}
              row={item}
            />
          );
      }
    },
    [cardWidth, getShelfSeeAll, listRows, metrics, reelGrid, rowPadding],
  );

  // A first page that cannot arrive offline would leave the skeleton up
  // forever; the error state explains it and reloads on reconnect.
  const empty =
    loading && offline ? (
      <ErrorState error={error} onRetry={onRetry} />
    ) : loading ? (
      <FeedSkeleton
        cardWidth={cardWidth}
        metrics={metrics}
        padding={rowPadding}
      />
    ) : error ? (
      <ErrorState error={error} onRetry={onRetry} />
    ) : (
      <EmptyState
        actionLabel={emptyActionLabel}
        message={emptyMessage ?? t("feed.empty.message")}
        onAction={onEmptyAction}
        title={emptyTitle ?? t("feed.empty.title")}
      />
    );

  return (
    <ShelfVideoSelectorProvider onElementFocused={onElementFocused}>
      {/*
       * The feed is one focus region: it claims focus when the screen opens, so
       * the first press on the remote moves within the grid instead of going
       * nowhere, and it hands focus back to the card that had it when the user
       * returns from a video. The leading margin is the region's margin, not
       * its padding: a focus region covers everything inside it, and a region
       * reaching into that margin swallows the Left press that leaves the feed
       * for the navigation rail.
       */}
      <TVFocusRegion style={[styles.region, {marginStart: leadingInset}]}>
        <FlatList
          ListEmptyComponent={empty}
          ListFooterComponent={loadingMore ? <FeedFooterLoader /> : undefined}
          ListHeaderComponent={
            <View style={rowPadding}>
              {ListHeaderComponent}
              {/* A remote cannot pull to refresh, so TV gets a focusable action. */}
              {onRefresh && Platform.isTV ? (
                <View style={{padding: theme.spacing.sm}}>
                  <AppButton
                    label={t("feed.refresh")}
                    loading={refreshing}
                    onPress={onRefresh}
                    variant={"secondary"}
                  />
                </View>
              ) : null}
            </View>
          }
          contentContainerStyle={{
            paddingTop: contentPadding.paddingTop,
            paddingBottom: contentPadding.paddingBottom,
            gap: metrics.gap,
            flexGrow: 1,
          }}
          data={rows}
          initialNumToRender={performance.initialNumToRender}
          keyExtractor={row => row.key}
          maxToRenderPerBatch={performance.maxToRenderPerBatch}
          onEndReached={handleEndReached}
          onEndReachedThreshold={0.6}
          onLayout={onLayout}
          onScroll={onScroll}
          scrollEventThrottle={onScroll ? 16 : undefined}
          removeClippedSubviews={performance.removeClippedSubviews}
          refreshControl={
            onRefresh && !Platform.isTV ? (
              <RefreshControl
                onRefresh={onRefresh}
                refreshing={refreshing}
                tintColor={theme.colors.textSecondary}
              />
            ) : undefined
          }
          renderItem={renderItem}
          testID={testID ?? "media-feed"}
          updateCellsBatchingPeriod={performance.updateCellsBatchingPeriod}
          windowSize={performance.windowSize}
        />
      </TVFocusRegion>
    </ShelfVideoSelectorProvider>
  );
}

const styles = StyleSheet.create({
  region: {
    flex: 1,
  },
});
