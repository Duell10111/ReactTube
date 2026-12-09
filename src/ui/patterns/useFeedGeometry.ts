import {useCallback, useLayoutEffect, useRef, useState} from "react";
import {useWindowDimensions, type LayoutChangeEvent} from "react-native";

import {
  getFeedContentPadding,
  getFeedGridLayout,
  getFeedLayoutClass,
  getFeedMetrics,
  getFeedRowPadding,
  resolveFeedWidth,
  splitFeedRowPadding,
  type FeedContentPadding,
  type FeedEdgeInsets,
  type FeedMetrics,
  type FeedRowPadding,
  type FeedWidthMeasurement,
} from "./feedLayout";
import {getFeedListPerformance, type ListPerformance} from "./feedPerformance";

import {useAppChrome} from "@/ui/layout";
import {spacing} from "@/ui/theme";

export interface FeedGeometry {
  metrics: FeedMetrics;
  cardWidth: number;
  /** Padding of the scroll content, including the TV overscan margin. */
  contentPadding: FeedContentPadding;
  /** The horizontal padding the rows carry; see `getFeedRowPadding`. */
  rowPadding: FeedRowPadding;
  /**
   * Margin the feed's focus region keeps outside itself on TV, so the region
   * starts at the first card and a Left press reaches the navigation rail.
   */
  leadingInset: number;
  /** Virtualization settings, which differ because the remote needs depth. */
  performance: ListPerformance;
  onLayout: (event: LayoutChangeEvent) => void;
}

/**
 * Column count and card width of a feed. The list reports its real width, which
 * already accounts for the navigation rail, the safe areas, and split layouts;
 * the window width is only the first guess before the first layout pass.
 *
 * That measured width also decides the column count, so a feed in a narrow
 * column lays itself out as the narrow feed it is.
 */
export function useFeedGeometry(
  insetsOverride?: FeedEdgeInsets,
  reelGrid = false,
): FeedGeometry {
  const {layout, railWidth, insets, contentInsets} = useAppChrome();
  const {width: windowWidth} = useWindowDimensions();
  const estimatedWidth = Math.max(
    0,
    windowWidth - railWidth - insets.left - insets.right,
  );
  const [measurement, setMeasurement] = useState<FeedWidthMeasurement>();
  const measuredWidth = resolveFeedWidth(
    measurement,
    windowWidth,
    estimatedWidth,
  );
  const windowWidthRef = useRef(windowWidth);
  windowWidthRef.current = windowWidth;
  const listRef =
    useRef<Extract<LayoutChangeEvent["currentTarget"], object>>(null);
  const feedLayout = getFeedLayoutClass(measuredWidth, layout);
  const baseMetrics = getFeedMetrics(feedLayout);
  const contentPadding = getFeedContentPadding(
    feedLayout,
    baseMetrics,
    insetsOverride ?? contentInsets,
  );
  const {leadingInset, rowPadding} = splitFeedRowPadding(
    feedLayout,
    getFeedRowPadding(contentPadding, spacing.sm),
  );

  const storeWidth = useCallback((width: number) => {
    const current = windowWidthRef.current;
    setMeasurement(previous =>
      previous?.width === width && previous.windowWidth === current
        ? previous
        : {width, windowWidth: current},
    );
  }, []);

  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const target = event.currentTarget;
      if (typeof target === "object") {
        listRef.current = target;
      }
      storeWidth(event.nativeEvent.layout.width);
    },
    [storeWidth],
  );

  // A list whose width does not change with the window (a fixed column, say)
  // reports no new layout after a rotation, so its measurement is taken again
  // here instead of being replaced by the estimate for good. The same applies
  // when the list reported its new width before the new window size arrived.
  useLayoutEffect(() => {
    listRef.current?.measure((_x, _y, width) => {
      if (width > 0) {
        storeWidth(width);
      }
    });
  }, [storeWidth, windowWidth]);

  const {metrics, cardWidth} = getFeedGridLayout(
    feedLayout,
    measuredWidth,
    baseMetrics,
    // The list reports its width from inside the leading margin, so on TV
    // that margin is already gone by the time the cards are measured.
    Math.max(
      0,
      contentPadding.paddingStart + contentPadding.paddingEnd - leadingInset,
    ),
    reelGrid,
  );

  return {
    metrics,
    cardWidth,
    contentPadding,
    rowPadding,
    leadingInset,
    performance: getFeedListPerformance(feedLayout),
    onLayout,
  };
}
