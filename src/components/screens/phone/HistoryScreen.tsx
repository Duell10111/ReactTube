import {useNavigation} from "@react-navigation/native";
import React, {
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import {
  RefreshControl,
  SectionList,
  StyleSheet,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type SectionListRenderItem,
} from "react-native";
import {useSafeAreaInsets} from "react-native-safe-area-context";

import {HistoryListHeader} from "@/components/history/HistoryListHeader";
import {HistorySkeleton} from "@/components/history/HistorySkeleton";
import ShelfVideoSelectorProvider from "@/context/ShelfVideoSelector";
import useHistory from "@/hooks/tv/useHistory";
import {useTranslation} from "@/localization";
import {AppText, EmptyState, ErrorState} from "@/ui/components";
import {
  FeedFooterLoader,
  MediaCard,
  MediaCardRow,
  MediaListRow,
  useFeedGeometry,
  useFeedPagination,
} from "@/ui/patterns";
import {
  buildHistorySections,
  type HistoryFilter,
  type HistoryRow,
} from "@/ui/patterns/historyLayout";
import {useAppTheme} from "@/ui/theme";

/** Narrowest short in the shorts grid; a phone ends up with three columns. */
const reelGridMinWidth = 110;
const reelGridMinColumns = 3;
/** Width of a short in a day's shorts row, close to the YouTube app. */
const reelShelfCardWidth = 150;

type HistorySectionData = {key: string; title?: string; data: HistoryRow[]};

/**
 * Touch watch history, laid out like the YouTube app: a large title that
 * scrolls away into the navigation bar, a search field, filter chips, and the
 * days as sections with each day's shorts in one row above compact list rows.
 */
export function HistoryScreen() {
  const {data, fetchMore, refresh, refreshing, loading, error} = useHistory();
  const {bottom, left, right} = useSafeAreaInsets();
  const {t} = useTranslation();
  const {theme} = useAppTheme();
  const navigation = useNavigation();
  const {width: windowWidth} = useWindowDimensions();
  const {metrics, rowPadding, performance, onLayout} = useFeedGeometry();

  const [filter, setFilter] = useState<HistoryFilter>("all");
  const [query, setQuery] = useState("");
  // Filtering a long history on every keystroke would make typing lag.
  const deferredQuery = useDeferredValue(query);
  const [listWidth, setListWidth] = useState(() =>
    Math.max(0, windowWidth - left - right),
  );
  const [listHeight, setListHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const [titleHeight, setTitleHeight] = useState(0);
  const [titleVisible, setTitleVisible] = useState(false);

  const horizontalPadding = Math.max(
    rowPadding.paddingStart,
    rowPadding.paddingEnd,
    theme.spacing.lg,
  );
  const innerWidth = Math.max(0, listWidth - horizontalPadding * 2);
  const gap = metrics.gap;
  const columns = metrics.columns;
  const entryWidth = Math.max(
    0,
    (innerWidth - gap * Math.max(0, columns - 1)) / columns,
  );
  const reelGap = theme.spacing.xs;
  const reelColumns = Math.max(
    reelGridMinColumns,
    Math.floor((innerWidth + reelGap) / (reelGridMinWidth + reelGap)),
  );
  const reelGridWidth = Math.max(
    0,
    (innerWidth - reelGap * (reelColumns - 1)) / reelColumns,
  );
  const reelShelfMetrics = useMemo(
    () => ({...metrics, reelCardWidth: reelShelfCardWidth, gap: reelGap}),
    [metrics, reelGap],
  );
  const padding = useMemo(
    () => ({paddingStart: horizontalPadding, paddingEnd: horizontalPadding}),
    [horizontalPadding],
  );

  const sections = useMemo<HistorySectionData[]>(
    () =>
      buildHistorySections(data, {
        filter,
        query: deferredQuery,
        columns,
        reelColumns,
      }),
    [columns, data, deferredQuery, filter, reelColumns],
  );

  const {loadingMore, handleEndReached} = useFeedPagination(
    fetchMore,
    data.length > 0,
  );

  // `onEndReached` only fires once the end is scrolled into view, so a first
  // page that does not fill the screen never asked for the next one. The same
  // happens when a filter or search leaves only a few entries visible. Pages
  // are loaded until the list is taller than the screen; a page that adds
  // nothing leaves the height unchanged, which ends the loop.
  useEffect(() => {
    if (loading || refreshing || data.length === 0 || listHeight === 0) {
      return;
    }

    if (contentHeight < listHeight * 1.5) {
      handleEndReached();
    }
  }, [
    contentHeight,
    data.length,
    handleEndReached,
    listHeight,
    loading,
    refreshing,
  ]);

  // The navigation bar only names the screen once the large title is gone.
  useLayoutEffect(() => {
    navigation.setOptions({
      title: titleVisible ? t("history.title") : "",
      headerShadowVisible: titleVisible,
    });
  }, [navigation, t, titleVisible]);

  const handleScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const passed =
        titleHeight > 0 && event.nativeEvent.contentOffset.y > titleHeight;
      setTitleVisible(previous => (previous === passed ? previous : passed));
    },
    [titleHeight],
  );

  const handleLayout = useCallback(
    (event: LayoutChangeEvent) => {
      onLayout(event);
      const {width, height} = event.nativeEvent.layout;
      setListWidth(previous => (previous === width ? previous : width));
      setListHeight(previous => (previous === height ? previous : height));
    },
    [onLayout],
  );

  const handleTitleLayout = useCallback((event: LayoutChangeEvent) => {
    const {height, y} = event.nativeEvent.layout;
    setTitleHeight(y + height);
  }, []);

  const renderItem = useCallback<
    SectionListRenderItem<HistoryRow, HistorySectionData>
  >(
    ({item}) => {
      switch (item.type) {
        case "reelShelf":
          return (
            <View style={{paddingVertical: theme.spacing.sm}}>
              <MediaCardRow
                elements={item.items}
                metrics={reelShelfMetrics}
                padding={padding}
                reelMetadataOverlay
                testID={"history-reel-shelf"}
              />
            </View>
          );
        case "reelGrid":
          return (
            <View
              style={[
                styles.row,
                padding,
                {gap: reelGap, paddingBottom: reelGap},
              ]}>
              {item.items.map((element, index) => (
                <MediaCard
                  element={element}
                  key={`${element.id}-${index}`}
                  metadataOverlay
                  width={reelGridWidth}
                />
              ))}
            </View>
          );
        case "entries":
          if (columns === 1) {
            return (
              <View style={[padding, {paddingVertical: theme.spacing.sm}]}>
                <MediaListRow
                  element={item.items[0]}
                  showVideoMenu
                  testID={"history-list-row"}
                  titleLines={3}
                  width={innerWidth}
                />
              </View>
            );
          }
          return (
            <View
              style={[
                styles.row,
                padding,
                {gap, paddingVertical: theme.spacing.sm},
              ]}>
              {item.items.map((element, index) => (
                <MediaCard
                  element={element}
                  key={`${element.id}-${index}`}
                  width={entryWidth}
                />
              ))}
            </View>
          );
      }
    },
    [
      columns,
      entryWidth,
      gap,
      innerWidth,
      padding,
      reelGap,
      reelGridWidth,
      reelShelfMetrics,
      theme.spacing.sm,
    ],
  );

  const renderSectionHeader = useCallback(
    ({section}: {section: HistorySectionData}) =>
      section.title ? (
        <View
          style={[
            padding,
            {paddingTop: theme.spacing.lg, paddingBottom: theme.spacing.sm},
          ]}>
          <AppText accessibilityRole={"header"} variant={"titleMedium"}>
            {section.title}
          </AppText>
        </View>
      ) : null,
    [padding, theme.spacing.lg, theme.spacing.sm],
  );

  const filtering = filter !== "all" || deferredQuery.trim().length > 0;
  const empty = loading ? (
    <HistorySkeleton horizontalPadding={horizontalPadding} width={innerWidth} />
  ) : error ? (
    <ErrorState error={error} onRetry={refresh} />
  ) : filtering && data.length > 0 ? (
    <EmptyState
      message={t("history.noResults.message")}
      title={t("history.noResults.title")}
    />
  ) : (
    <EmptyState
      message={t("history.empty.message")}
      title={t("history.empty.title")}
    />
  );

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: theme.colors.background,
          paddingLeft: left,
          paddingRight: right,
        },
      ]}>
      <ShelfVideoSelectorProvider>
        <SectionList<HistoryRow, HistorySectionData>
          ListEmptyComponent={empty}
          ListFooterComponent={loadingMore ? <FeedFooterLoader /> : undefined}
          ListHeaderComponent={
            <HistoryListHeader
              filter={filter}
              horizontalPadding={horizontalPadding}
              onCleared={refresh}
              onFilterChange={setFilter}
              onQueryChange={setQuery}
              onTitleLayout={handleTitleLayout}
              query={query}
            />
          }
          contentContainerStyle={[
            styles.content,
            {paddingTop: theme.spacing.sm, paddingBottom: bottom},
          ]}
          initialNumToRender={performance.initialNumToRender}
          keyExtractor={row => row.key}
          keyboardDismissMode={"on-drag"}
          keyboardShouldPersistTaps={"handled"}
          maxToRenderPerBatch={performance.maxToRenderPerBatch}
          onEndReached={handleEndReached}
          onContentSizeChange={(_width, height) => setContentHeight(height)}
          onEndReachedThreshold={0.6}
          onLayout={handleLayout}
          onScroll={handleScroll}
          refreshControl={
            <RefreshControl
              onRefresh={refresh}
              refreshing={refreshing}
              tintColor={theme.colors.textSecondary}
            />
          }
          removeClippedSubviews={performance.removeClippedSubviews}
          renderItem={renderItem}
          renderSectionHeader={renderSectionHeader}
          scrollEventThrottle={32}
          sections={sections}
          // The days scroll away like in the YouTube app; only the navigation
          // bar stays.
          stickySectionHeadersEnabled={false}
          testID={"history-section-feed"}
          updateCellsBatchingPeriod={performance.updateCellsBatchingPeriod}
          windowSize={performance.windowSize}
        />
      </ShelfVideoSelectorProvider>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
  },
});
